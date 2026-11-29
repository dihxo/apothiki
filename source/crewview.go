package main

// Δημόσια (με μυστικό σύνδεσμο) προβολή προγράμματος συνεργείου — ΧΩΡΙΣ τιμές.

import (
	"crypto/subtle"
	"fmt"
	"net/http"
	"sort"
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
	for _, s := range db.Colls["sched"] {
		d, cid := sv(s, "date"), sv(s, "cid")
		if d < from || d > to || db.Colls["crew"][cid] == nil {
			continue
		}
		list, _ := s["items"].([]any)
		for _, x := range list {
			it, _ := x.(map[string]any)
			e := ent{cid, d, sv(it, "from"), sv(it, "to"), sv(s, "note")}
			switch sv(it, "t") {
			case "off":
				l, _ := off[cid].([]any)
				off[cid] = append(l, map[string]any{"start": d, "end": d, "note": "Ρεπό"})
			case "wh":
				k := "wh_" + d
				byKey[k] = append(byKey[k], e)
				items = append(items, item{k, map[string]any{"key": k, "number": "", "title": "🏭 Αποθήκη", "status": "wh", "start": d, "end": d}, e})
			case "job":
				id := sv(it, "ev")
				o := map[string]any{"key": id, "number": "", "title": sv(it, "title"), "venue": sv(it, "loc"), "status": "reserved", "start": d, "end": d}
				if sv(it, "kind") == "opt" {
					o["status"] = "option"
				}
				if ev, ok := evs[id]; ok {
					o["title"], o["venue"], o["start"], o["end"], o["startTime"], o["endTime"] = ev.Title, ev.Location, ev.Start, ev.End, ev.StartTime, ev.EndTime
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
