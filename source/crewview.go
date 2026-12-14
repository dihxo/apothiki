package main

// Δημόσια (με μυστικό σύνδεσμο) προβολή προγράμματος συνεργείου — ΧΩΡΙΣ τιμές.

import (
	"crypto/subtle"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"
)

func sv(m map[string]any, k string) string {
	if m == nil {
		return ""
	}
	if v, ok := m[k]; ok && v != nil {
		return fmt.Sprint(v)
	}
	return ""
}

func hCrewView(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	k := r.URL.Query().Get("k")
	mu.RLock()
	defer mu.RUnlock()
	comp := db.Colls["settings"]["company"]
	tok := sv(comp, "crewToken")
	if len(tok) < 16 || len(k) != len(tok) || subtle.ConstantTimeCompare([]byte(k), []byte(tok)) != 1 {
		time.Sleep(400 * time.Millisecond)
		fail(w, 403, "Ο σύνδεσμος δεν είναι έγκυρος. Ζήτησε τον νέο σύνδεσμο από το γραφείο.")
		return
	}
	now := time.Now()
	from := now.AddDate(0, 0, -10).Format("2006-01-02")
	to := now.AddDate(0, 0, 90).Format("2006-01-02")

	type person struct {
		ID   string `json:"id"`
		Name string `json:"name"`
		Role string `json:"role"`
	}
	people := []person{}
	for id, c := range db.Colls["crew"] {
		if c["inactive"] == true {
			continue
		}
		people = append(people, person{id, sv(c, "name"), sv(c, "role")})
	}
	sort.Slice(people, func(i, j int) bool { return people[i].Name < people[j].Name })

	custName := func(id string) string {
		c := db.Colls["customers"][id]
		if c == nil {
			return ""
		}
		if n := sv(c, "company"); n != "" {
			return n
		}
		return sv(c, "name")
	}
	prodName := func(id string) string { return sv(db.Colls["products"][id], "name") }
	crewName := func(id string) string { return sv(db.Colls["crew"][id], "name") }

	_ = custName
	_ = prodName
	crewRole := func(id string) string { return sv(db.Colls["crew"][id], "role") }
	jobs := []map[string]any{}
	off := map[string]any{}
	for id, c := range db.Colls["crew"] {
		if v, ok := c["off"].([]any); ok {
			off[id] = append([]any{}, v...)
		}
	}
	// πρόγραμμα από το «Συνεργείο → Πρόγραμμα» (δουλειές ημερολογίου / Αποθήκη / Ρεπό)
	evs := map[string]calEvent{}
	for _, e := range calEventsBetween(from, to) {
		evs[e.ID] = e
	}
	// ρεπό από το ημερολόγιο (κίτρινα γεγονότα με το όνομα του ατόμου στον τίτλο)
	hasSched := func(cid, d string) bool {
		if s := db.Colls["sched"][cid+"_"+d]; s != nil {
			if l, _ := s["items"].([]any); len(l) > 0 {
				return true
			}
		}
		return false
	}
	calOff := map[string]bool{}
	for _, e := range evs {
		if e.Kind != "off" || strings.Contains(e.Desc, "#apothiki-repo") { // τα δικά μας γεγονότα είναι αντίγραφο του προγράμματος
			continue
		}
		cid := offWho(e.Title+" "+e.Desc, db.Colls["crew"])
		if cid == "" {
			continue
		}
		for t, _ := time.Parse("2006-01-02", e.Start); t.Format("2006-01-02") <= e.End; t = t.AddDate(0, 0, 1) {
			d := t.Format("2006-01-02")
			if d < from || d > to || hasSched(cid, d) {
				continue
			}
			calOff[cid+"_"+d] = true
			l, _ := off[cid].([]any)
			off[cid] = append(l, map[string]any{"start": d, "end": d, "note": "Ρεπό"})
		}
	}
	type ent struct {
		cid, d, from, to, note string
	}
	byKey := map[string][]ent{}
	type item struct {
		key   string
		order map[string]any
		e     ent
	}
	var items []item
	postTitle := map[string]string{"wh": "🏭 Αποθήκη", "office": "🏢 Γραφείο"}
	addPost := func(t string, e ent) {
		k := t + "_" + e.d
		byKey[k] = append(byKey[k], e)
		items = append(items, item{k, map[string]any{"key": k, "number": "", "title": postTitle[t], "status": t, "start": e.d, "end": e.d}, e})
	}
	// μόνιμη θέση (Γραφείο / Αποθήκη) Δευτ–Παρ όταν δεν έχει δοθεί πρόγραμμα ούτε άδεια
	for cid, c := range db.Colls["crew"] {
		post := sv(c, "post")
		if c["inactive"] == true || postTitle[post] == "" {
			continue
		}
		leaves, _ := c["off"].([]any)
		for t := now.AddDate(0, 0, -10); t.Format("2006-01-02") <= to; t = t.AddDate(0, 0, 1) {
			d := t.Format("2006-01-02")
			if wd := t.Weekday(); wd == time.Saturday || wd == time.Sunday {
				continue
			}
			if s := db.Colls["sched"][cid+"_"+d]; s != nil {
				if l, _ := s["items"].([]any); len(l) > 0 {
					continue
				}
			}
			onLeave := false
			for _, x := range leaves {
				m, _ := x.(map[string]any)
				st, en := sv(m, "start"), sv(m, "end")
				if en == "" {
					en = st
				}
				if st <= d && en >= d {
					onLeave = true
					break
				}
			}
			if !onLeave && !calOff[cid+"_"+d] {
				addPost(post, ent{cid, d, "", "", ""})
			}
		}
	}
	for _, s := range db.Colls["sched"] {
		d, cid := sv(s, "date"), sv(s, "cid")
		if d < from || d > to || db.Colls["crew"][cid] == nil {
			continue
		}
		list, _ := s["items"].([]any)
		for _, x := range list {
			it, _ := x.(map[string]any)
			e := ent{cid, d, "", "", sv(s, "note")} // χωρίς ώρες
			switch sv(it, "t") {
			case "off":
				l, _ := off[cid].([]any)
				off[cid] = append(l, map[string]any{"start": d, "end": d, "note": "Ρεπό"})
			case "wh", "office":
				addPost(sv(it, "t"), e)
			case "job":
				id := sv(it, "ev")
				o := map[string]any{"key": id, "number": "", "title": sv(it, "title"), "venue": sv(it, "loc"), "status": "reserved", "start": d, "end": d}
				if sv(it, "kind") == "opt" {
					o["status"] = "option"
				}
				if ev, ok := evs[id]; ok {
					o["title"], o["venue"], o["start"], o["end"] = ev.Title, ev.Location, ev.Start, ev.End
					o["status"] = map[bool]string{true: "option", false: "reserved"}[ev.Kind == "opt"]
				}
				byKey[id] = append(byKey[id], e)
				items = append(items, item{id, o, e})
			}
		}
	}
	for _, it := range items {
		team := []map[string]any{}
		for _, m := range byKey[it.key] {
			team = append(team, map[string]any{"cid": m.cid, "name": crewName(m.cid), "role": crewRole(m.cid), "start": m.d, "end": m.d, "from": m.from, "to": m.to})
		}
		jobs = append(jobs, map[string]any{"cid": it.e.cid, "role": crewRole(it.e.cid), "start": it.e.d, "end": it.e.d,
			"from": it.e.from, "to": it.e.to, "note": it.e.note, "order": it.order, "team": team, "equipment": []any{}})
	}
	sort.Slice(jobs, func(i, j int) bool {
		return fmt.Sprint(jobs[i]["start"], jobs[i]["from"]) < fmt.Sprint(jobs[j]["start"], jobs[j]["from"])
	})
	writeJSON(w, 200, map[string]any{"company": sv(comp, "name"), "people": people, "jobs": jobs, "off": off, "today": now.Format("2006-01-02")})
}

// offWho: ποιο άτομο του συνεργείου αναφέρει ο τίτλος (επώνυμο +2, όνομα +1)· "" αν δεν βρεθεί ή είναι αμφίσημο
func offWho(title string, crew map[string]Doc) string {
	tt := normToks(title)
	for _, t := range tt {
		if n := nickNames[t]; n != "" {
			tt = append(tt, n)
		}
	}
	if len(tt) == 0 {
		return ""
	}
	any1 := func(x string) bool {
		for _, t := range tt {
			if tokMatch(t, x) {
				return true
			}
		}
		return false
	}
	best, bs, tie := "", 0, false
	for id, c := range crew {
		if c["inactive"] == true {
			continue
		}
		name := sv(c, "name")
		nick := ""
		if i := strings.Index(name, "("); i >= 0 {
			if j := strings.Index(name[i:], ")"); j > 0 {
				nick = name[i+1 : i+j]
				name = name[:i] + name[i+j+1:]
			}
		}
		parts := normToks(name)
		if len(parts) == 0 {
			continue
		}
		sc := 0
		if any1(parts[0]) {
			sc += 2
		}
		for _, f := range append(append(parts[1:], normToks(nick)...), normToks(sv(c, "calName"))...) {
			if any1(f) {
				sc++
				break
			}
		}
		if sc > bs {
			best, bs, tie = id, sc, false
		} else if sc > 0 && sc == bs {
			tie = true
		}
	}
	if bs == 0 || tie {
		return ""
	}
	return best
}

func normToks(s string) []string {
	r := strings.NewReplacer("ά", "α", "έ", "ε", "ή", "η", "ί", "ι", "ό", "ο", "ύ", "υ", "ώ", "ω", "ϊ", "ι", "ϋ", "υ", "ΐ", "ι", "ΰ", "υ", "ς", "σ")
	s = r.Replace(strings.ToLower(s))
	var out []string
	for _, t := range strings.FieldsFunc(s, func(c rune) bool {
		return !((c >= 'a' && c <= 'z') || (c >= 'α' && c <= 'ω') || (c >= '0' && c <= '9'))
	}) {
		if len([]rune(t)) >= 3 {
			out = append(out, t)
		}
	}
	return out
}

func tokMatch(a, b string) bool {
	if a == b {
		return true
	}
	ra, rb := []rune(a), []rune(b)
	if d := len(ra) - len(rb); d > 2 || d < -2 {
		return false
	}
	i := 0
	for i < len(ra) && i < len(rb) && ra[i] == rb[i] {
		i++
	}
	m := len(ra)
	if len(rb) < m {
		m = len(rb)
	}
	return i >= 4 && i >= m-2
}

// χαϊδευτικά → κανονικό όνομα (χωρίς τόνους, σ αντί ς)
var nickNames = map[string]string{"θοδωρησ": "θεοδωροσ", "θοδωροσ": "θεοδωροσ", "θοδωρη": "θεοδωροσ", "γιωργοσ": "γεωργιοσ", "γιωργη": "γεωργιοσ", "γιωργησ": "γεωργιοσ", "κωστασ": "κωνσταντινοσ", "κωστα": "κωνσταντινοσ", "κωστησ": "κωνσταντινοσ", "ντινοσ": "κωνσταντινοσ", "θυμιοσ": "ευθυμιοσ", "θυμιο": "ευθυμιοσ", "μακησ": "ευθυμιοσ", "μακη": "ευθυμιοσ", "μπαμπησ": "χαραλαμποσ", "μπαμπη": "χαραλαμποσ", "χαρησ": "χαραλαμποσ", "χαρη": "χαραλαμποσ", "τακησ": "παναγιωτησ", "τακη": "παναγιωτησ", "πανοσ": "παναγιωτησ", "πανο": "παναγιωτησ", "μητσοσ": "δημητριοσ", "μητσο": "δημητριοσ", "ακησ": "κλεανθησ", "αλεκα": "αλεξανδρα", "αλεξ": "αλεξανδρα", "λενα": "ελενη", "ρενα": "ειρηνη", "αγγελη": "αγγελοσ"}
