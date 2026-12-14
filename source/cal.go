package main

// Ημερολόγια Google (ή οποιοδήποτε iCal): ο server διαβάζει τις «μυστικές διευθύνσεις iCal»
// κάθε λίγα λεπτά, μόνο για ανάγνωση, και κρατά τις δουλειές στη μνήμη για το πρόγραμμα συνεργείου.

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	_ "time/tzdata"
)

type calFeed struct {
	URL   string         `json:"url"`
	Kind  string         `json:"kind"`                // ok = κλεισμένες (πράσινο), opt = προς επιβεβαίωση (πορτοκαλί)
	OkC   []string       `json:"okColors,omitempty"`  // Apps Script: χρώματα γεγονότων για «κλεισμένες»
	OptC  []string       `json:"optColors,omitempty"` // Apps Script: χρώματα για «προς επιβεβαίωση»
	OffC  *[]string      `json:"offColors,omitempty"` // Apps Script: χρώματα για ρεπό ατόμων (nil = προεπιλογή «5» Μπανάνα)
	Name  string         `json:"name"`
	Error string         `json:"error,omitempty"`
	Count int            `json:"count"`
	At    int64          `json:"at"`
	Seen  map[string]int `json:"seen,omitempty"` // χρώματα που βρέθηκαν (για τις ρυθμίσεις)
}

func isGAS(u string) bool {
	return strings.Contains(u, "script.google.com/macros/") || (os.Getenv("WH_CAL_ALLOW_HTTP") != "" && strings.Contains(u, "/macros/"))
}

type calConf struct {
	Feeds []calFeed `json:"feeds"`
}
type calEvent struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Location  string `json:"location,omitempty"`
	Desc      string `json:"desc,omitempty"`
	Start     string `json:"start"`
	End       string `json:"end"`
	StartTime string `json:"startTime,omitempty"`
	EndTime   string `json:"endTime,omitempty"`
	AllDay    bool   `json:"allDay,omitempty"`
	Kind      string `json:"kind"`
	Feed      string `json:"feed,omitempty"`
}

var (
	calMu     sync.RWMutex
	calCfg    calConf
	calEvents []calEvent
	calAt     int64
	calKick   = make(chan struct{}, 1)
	athens, _ = time.LoadLocation("Europe/Athens")
)

func calPath() string { return filepath.Join(dataDir, "calendars.json") }

func calLoad() {
	calMu.Lock()
	defer calMu.Unlock()
	if b, err := os.ReadFile(calPath()); err == nil {
		json.Unmarshal(b, &calCfg)
	}
}
func calSaveLocked() {
	b, _ := json.MarshalIndent(calCfg, "", "  ")
	tmp := calPath() + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		os.Rename(tmp, calPath())
	}
}

func calStart() {
	if athens == nil {
		athens = time.Local
	}
	calLoad()
	go func() {
		for {
			calRefresh()
			select {
			case <-calKick:
			case <-time.After(5 * time.Minute):
			}
		}
	}()
}

var calHTTP = &http.Client{Timeout: 60 * time.Second}

func calRefresh() {
	calMu.RLock()
	feeds := append([]calFeed(nil), calCfg.Feeds...)
	calMu.RUnlock()
	var all []calEvent
	for i := range feeds {
		evs, err := calFetch(feeds[i])
		feeds[i].At = now()
		if isGAS(feeds[i].URL) {
			feeds[i].Seen = gasSeen(feeds[i].URL)
		}
		if err != nil {
			feeds[i].Error = err.Error()
			feeds[i].Count = 0
			continue
		}
		feeds[i].Error = ""
		feeds[i].Count = len(evs)
		all = append(all, evs...)
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Start+all[i].StartTime < all[j].Start+all[j].StartTime })
	calMu.Lock()
	// κρατάμε τις καταστάσεις μόνο αν δεν άλλαξαν οι διευθύνσεις στο μεταξύ
	if len(calCfg.Feeds) == len(feeds) {
		for i := range feeds {
			if calCfg.Feeds[i].URL == feeds[i].URL {
				calCfg.Feeds[i].Error, calCfg.Feeds[i].Count, calCfg.Feeds[i].At, calCfg.Feeds[i].Seen = feeds[i].Error, feeds[i].Count, feeds[i].At, feeds[i].Seen
			}
		}
	}
	calEvents = all
	calAt = now()
	calMu.Unlock()
	okAll := len(feeds) > 0
	for _, f := range feeds {
		if f.Error != "" {
			okAll = false
		}
	}
	if okAll && len(all) > 0 {
		calCleanup(all)
	}
}

// calCleanup: όταν μια δουλειά σβηστεί από το ημερολόγιο, φεύγει και από το πρόγραμμα του συνεργείου
func calCleanup(all []calEvent) {
	ids := map[string]bool{}
	for _, e := range all {
		ids[e.ID] = true
	}
	t := time.Now().In(athens)
	from, to := t.AddDate(0, 0, -55).Format("2006-01-02"), t.AddDate(0, 0, 235).Format("2006-01-02")
	mu.Lock()
	n := 0
	for id, s := range db.Colls["sched"] {
		d := sv(s, "date")
		if d < from || d > to {
			continue
		}
		items, _ := s["items"].([]any)
		var keep []any
		for _, it := range items {
			m, _ := it.(map[string]any)
			if m != nil && sv(m, "t") == "job" && sv(m, "ev") != "" && !ids[sv(m, "ev")] {
				n++
				continue
			}
			keep = append(keep, it)
		}
		if len(keep) == len(items) {
			continue
		}
		if len(keep) == 0 && strings.TrimSpace(sv(s, "note")) == "" {
			delete(db.Colls["sched"], id)
			continue
		}
		s2 := Doc{}
		for k, v := range s {
			s2[k] = v
		}
		if keep == nil {
			keep = []any{}
		}
		s2["items"] = keep
		s2["updatedAt"] = now()
		s2["updatedBy"] = "Ημερολόγιο Google"
		db.Colls["sched"][id] = s2
	}
	if n == 0 {
		mu.Unlock()
		return
	}
	db.Version++
	addLogLocked("Ημερολόγιο Google", fmt.Sprintf("Αφαιρέθηκαν %d αναθέσεις σε δουλειές που σβήστηκαν από το ημερολόγιο", n))
	saveDBLocked()
	v := db.Version
	mu.Unlock()
	broadcast(v)
}

func calFetch(f calFeed) ([]calEvent, error) {
	u := strings.TrimSpace(f.URL)
	if strings.HasPrefix(u, "webcal://") {
		u = "https://" + strings.TrimPrefix(u, "webcal://")
	}
	if !strings.HasPrefix(u, "https://") && !(os.Getenv("WH_CAL_ALLOW_HTTP") != "" && strings.HasPrefix(u, "http://127.0.0.1")) {
		return nil, fmt.Errorf("η διεύθυνση πρέπει να ξεκινά με https://")
	}
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "DIHXO-Apothiki/1.0")
	res, err := calHTTP.Do(req)
	if err != nil {
		msg := err.Error()
		if i := strings.LastIndex(msg, ": "); i >= 0 {
			msg = msg[i+2:]
		}
		return nil, fmt.Errorf("δεν υπάρχει σύνδεση (%s)", msg)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("το ημερολόγιο απάντησε %d — έλεγξε τη διεύθυνση", res.StatusCode)
	}
	b, _ := io.ReadAll(io.LimitReader(res.Body, 30<<20))
	if isGAS(u) {
		return parseGAS(b, f)
	}
	if !strings.Contains(string(b[:min(len(b), 4000)]), "BEGIN:VCALENDAR") {
		return nil, fmt.Errorf("η διεύθυνση δεν είναι ημερολόγιο iCal")
	}
	return parseICS(string(b), f), nil
}

func icsUnescape(s string) string {
	r := strings.NewReplacer(`\n`, "\n", `\N`, "\n", `\,`, ",", `\;`, ";", `\\`, `\`)
	return strings.TrimSpace(r.Replace(s))
}

// διαβάζει DTSTART/DTEND → τοπική ημερομηνία/ώρα Αθήνας
func icsTime(params, val string) (time.Time, bool, bool) {
	val = strings.TrimSpace(val)
	if strings.Contains(params, "VALUE=DATE") || len(val) == 8 {
		t, err := time.ParseInLocation("20060102", val[:min(8, len(val))], athens)
		return t, true, err == nil
	}
	loc := athens
	if i := strings.Index(params, "TZID="); i >= 0 {
		tz := params[i+5:]
		if j := strings.IndexAny(tz, ";:"); j >= 0 {
			tz = tz[:j]
		}
		if l, err := time.LoadLocation(strings.Trim(tz, `"`)); err == nil {
			loc = l
		}
	}
	if strings.HasSuffix(val, "Z") {
		t, err := time.Parse("20060102T150405Z", val)
		return t.In(athens), false, err == nil
	}
	t, err := time.ParseInLocation("20060102T150405", val, loc)
	return t.In(athens), false, err == nil
}

func parseICS(s string, f calFeed) []calEvent {
	// ξεδίπλωμα γραμμών (RFC 5545: συνέχεια με κενό/tab)
	var lines []string
	sc := bufio.NewScanner(strings.NewReader(s))
	sc.Buffer(make([]byte, 1<<20), 8<<20)
	for sc.Scan() {
		l := strings.TrimRight(sc.Text(), "\r")
		if (strings.HasPrefix(l, " ") || strings.HasPrefix(l, "\t")) && len(lines) > 0 {
			lines[len(lines)-1] += l[1:]
			continue
		}
		lines = append(lines, l)
	}
	nowT := time.Now().In(athens)
	minD := nowT.AddDate(0, 0, -120).Format("2006-01-02")
	maxD := nowT.AddDate(1, 0, 0).Format("2006-01-02")
	var out []calEvent
	var cur map[string][2]string
	for _, l := range lines {
		switch l {
		case "BEGIN:VEVENT":
			cur = map[string][2]string{}
			continue
		case "END:VEVENT":
			if cur != nil {
				if ev, ok := icsEvent(cur, f); ok && ev.End >= minD && ev.Start <= maxD {
					out = append(out, ev)
				}
			}
			cur = nil
			continue
		}
		if cur == nil {
			continue
		}
		i := strings.Index(l, ":")
		if i < 0 {
			continue
		}
		key, val := l[:i], l[i+1:]
		params := ""
		if j := strings.Index(key, ";"); j >= 0 {
			key, params = key[:j], key[j:]
		}
		if _, dup := cur[key]; !dup {
			cur[key] = [2]string{params, val}
		}
	}
	return out
}

func icsEvent(m map[string][2]string, f calFeed) (calEvent, bool) {
	if strings.EqualFold(m["STATUS"][1], "CANCELLED") {
		return calEvent{}, false
	}
	ds, ok := m["DTSTART"]
	if !ok {
		return calEvent{}, false
	}
	st, allDay, ok1 := icsTime(ds[0], ds[1])
	if !ok1 {
		return calEvent{}, false
	}
	en := st
	if de, ok := m["DTEND"]; ok {
		if t, _, ok2 := icsTime(de[0], de[1]); ok2 {
			en = t
		}
	}
	ev := calEvent{Title: icsUnescape(m["SUMMARY"][1]), Location: icsUnescape(m["LOCATION"][1]), Desc: icsUnescape(m["DESCRIPTION"][1]), AllDay: allDay, Feed: f.Name}
	if ev.Title == "" {
		ev.Title = "(χωρίς τίτλο)"
	}
	if len([]rune(ev.Desc)) > 600 {
		ev.Desc = string([]rune(ev.Desc)[:600]) + "…"
	}
	ev.Start = st.Format("2006-01-02")
	if allDay {
		if en.After(st) {
			en = en.AddDate(0, 0, -1) // το DTEND ολοήμερων είναι «την επόμενη»
		}
		ev.End = en.Format("2006-01-02")
	} else {
		ev.StartTime = st.Format("15:04")
		ev.EndTime = en.Format("15:04")
		e := en
		if e.After(st) && e.Hour() == 0 && e.Minute() == 0 {
			e = e.Add(-time.Minute) // λήξη στις 00:00 = την προηγούμενη μέρα
		}
		ev.End = e.Format("2006-01-02")
	}
	if ev.End < ev.Start {
		ev.End = ev.Start
	}
	ev.Kind = f.Kind
	if ev.Kind != "opt" {
		ev.Kind = "ok"
	}
	low := strings.ToLower(ev.Title)
	if strings.EqualFold(m["STATUS"][1], "TENTATIVE") || strings.Contains(low, "option") || strings.Contains(low, "προς επιβεβαίωση") || strings.HasPrefix(low, "?") || strings.HasSuffix(low, "?") {
		ev.Kind = "opt"
	}
	uid := m["UID"][1]
	if uid == "" {
		uid = ev.Title
	}
	ev.ID = calID(uid + "|" + ev.Start)
	return ev, true
}

func calID(s string) string {
	h := uint64(1469598103934665603)
	for i := 0; i < len(s); i++ {
		h ^= uint64(s[i])
		h *= 1099511628211
	}
	return fmt.Sprintf("ev%x", h)
}

func calEventsBetween(from, to string) []calEvent {
	calMu.RLock()
	defer calMu.RUnlock()
	out := []calEvent{}
	for _, e := range calEvents {
		if e.End >= from && e.Start <= to {
			out = append(out, e)
		}
	}
	return out
}

func hCalEvents(w http.ResponseWriter, r *http.Request, u Doc) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if from == "" {
		from = time.Now().AddDate(0, 0, -30).Format("2006-01-02")
	}
	if to == "" {
		to = time.Now().AddDate(0, 0, 120).Format("2006-01-02")
	}
	calMu.RLock()
	n, at := len(calCfg.Feeds), calAt
	calMu.RUnlock()
	writeJSON(w, 200, map[string]any{"events": calEventsBetween(from, to), "feeds": n, "at": at})
}

func calMask(u string) string {
	if len(u) < 30 {
		return u
	}
	return u[:28] + "…" + u[len(u)-10:]
}

func hCalConfigGet(w http.ResponseWriter, r *http.Request, u Doc) {
	calMu.RLock()
	defer calMu.RUnlock()
	out := []map[string]any{}
	for _, f := range calCfg.Feeds {
		we, wa := repoStatusFor(f.URL)
		out = append(out, map[string]any{"url": calMask(f.URL), "kind": f.Kind, "name": f.Name, "error": f.Error, "count": f.Count, "at": f.At, "gas": isGAS(f.URL), "okColors": f.OkC, "optColors": f.OptC, "offColors": offColors(f), "seen": f.Seen, "writeError": we, "writeAt": wa})
	}
	writeJSON(w, 200, map[string]any{"feeds": out, "at": calAt})
}

func hCalConfigSave(w http.ResponseWriter, r *http.Request, u Doc) {
	var in struct {
		Feeds []struct {
			URL  string    `json:"url"`
			Keep int       `json:"keep"` // >=1: κράτα την υπάρχουσα διεύθυνση #keep-1 (το πεδίο έρχεται κρυμμένο)
			Kind string    `json:"kind"`
			Name string    `json:"name"`
			OkC  []string  `json:"okColors"`
			OptC []string  `json:"optColors"`
			OffC *[]string `json:"offColors"`
		} `json:"feeds"`
	}
	if err := readJSON(r, &in); err != nil || len(in.Feeds) > 10 {
		fail(w, 400, "Μη έγκυρα δεδομένα")
		return
	}
	calMu.Lock()
	old := calCfg.Feeds
	var nf []calFeed
	for _, f := range in.Feeds {
		url := strings.TrimSpace(f.URL)
		if f.Keep >= 1 && f.Keep <= len(old) && url == "" {
			url = old[f.Keep-1].URL
		}
		if url == "" {
			continue
		}
		if !strings.HasPrefix(url, "https://") && !strings.HasPrefix(url, "webcal://") && !(os.Getenv("WH_CAL_ALLOW_HTTP") != "" && strings.HasPrefix(url, "http://127.0.0.1")) {
			calMu.Unlock()
			fail(w, 400, "Η διεύθυνση πρέπει να ξεκινά με https://")
			return
		}
		k := f.Kind
		if k != "opt" {
			k = "ok"
		}
		nf = append(nf, calFeed{URL: url, Kind: k, Name: strings.TrimSpace(f.Name), OkC: f.OkC, OptC: f.OptC, OffC: f.OffC})
	}
	calCfg.Feeds = nf
	calSaveLocked()
	calMu.Unlock()
	mu.Lock()
	addLogLocked(userName(u), "Ρυθμίσεις ημερολογίων")
	saveDBLocked()
	mu.Unlock()
	select {
	case calKick <- struct{}{}:
	default:
	}
	go repoSyncFuture()
	writeJSON(w, 200, map[string]any{"ok": true})
}

func hCalRefresh(w http.ResponseWriter, r *http.Request, u Doc) {
	repoSyncFuture()
	calRefresh()
	hCalConfigGet(w, r, u)
}

/* ---------- Google Apps Script (με χρώματα γεγονότων) ---------- */

var gasSeenMu sync.Mutex
var gasSeenMap = map[string]map[string]int{}

func gasSeen(u string) map[string]int {
	gasSeenMu.Lock()
	defer gasSeenMu.Unlock()
	return gasSeenMap[u]
}

func parseGAS(b []byte, f calFeed) ([]calEvent, error) {
	var in struct {
		Calendar string `json:"calendar"`
		Error    string `json:"error"`
		Events   []struct {
			ID       string `json:"id"`
			Title    string `json:"title"`
			Location string `json:"location"`
			Desc     string `json:"desc"`
			AllDay   bool   `json:"allDay"`
			Start    string `json:"start"`
			End      string `json:"end"`
			Color    string `json:"color"`
		} `json:"events"`
	}
	if err := json.Unmarshal(b, &in); err != nil {
		if strings.Contains(string(b[:min(len(b), 3000)]), "<html") || strings.Contains(string(b[:min(len(b), 3000)]), "<HTML") {
			return nil, fmt.Errorf("το script δεν είναι δημοσιευμένο για «Οποιονδήποτε» ή χρειάζεται νέα έγκριση")
		}
		return nil, fmt.Errorf("μη έγκυρη απάντηση από το script")
	}
	if in.Error != "" {
		return nil, fmt.Errorf("script: %s", in.Error)
	}
	okC, optC := f.OkC, f.OptC
	if len(okC) == 0 && len(optC) == 0 {
		okC, optC = []string{"10", "2"}, []string{"6"}
	}
	has := func(l []string, c string) bool {
		for _, x := range l {
			if x == c {
				return true
			}
		}
		return false
	}
	seen := map[string]int{}
	var out []calEvent
	for _, e := range in.Events {
		c := e.Color
		if c == "" {
			c = "0"
		}
		seen[c]++
		kind := ""
		if has(okC, c) {
			kind = "ok"
		} else if has(optC, c) {
			kind = "opt"
		} else if has(offColors(f), c) {
			kind = "off"
		} else {
			continue
		}
		st, err1 := time.Parse(time.RFC3339, e.Start)
		en, err2 := time.Parse(time.RFC3339, e.End)
		if err1 != nil || err2 != nil {
			continue
		}
		st, en = st.In(athens), en.In(athens)
		ev := calEvent{Title: strings.TrimSpace(e.Title), Location: strings.TrimSpace(e.Location), Desc: e.Desc, AllDay: e.AllDay, Kind: kind, Feed: f.Name}
		if ev.Title == "" {
			ev.Title = "(χωρίς τίτλο)"
		}
		ev.Start = st.Format("2006-01-02")
		if e.AllDay {
			if en.After(st) {
				en = en.AddDate(0, 0, -1)
			}
			ev.End = en.Format("2006-01-02")
		} else {
			ev.StartTime, ev.EndTime = st.Format("15:04"), en.Format("15:04")
			x := en
			if x.After(st) && x.Hour() == 0 && x.Minute() == 0 {
				x = x.Add(-time.Minute)
			}
			ev.End = x.Format("2006-01-02")
		}
		if ev.End < ev.Start {
			ev.End = ev.Start
		}
		low := strings.ToLower(ev.Title)
		if kind != "off" && strings.Contains(low, "option") || strings.HasPrefix(low, "?") || strings.HasSuffix(low, "?") {
			ev.Kind = "opt"
		}
		ev.ID = calID(e.ID + "|" + ev.Start)
		out = append(out, ev)
	}
	gasSeenMu.Lock()
	gasSeenMap[f.URL] = seen
	gasSeenMu.Unlock()
	return out, nil
}

func offColors(f calFeed) []string {
	if f.OffC == nil {
		return []string{"5"}
	}
	return *f.OffC
}
