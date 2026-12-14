package main

// Ρεπό → Google Calendar.
// Κάθε φορά που αλλάζει το πρόγραμμα μιας ημέρας, ο server στέλνει στο Apps Script τη λίστα
// με όσους έχουν ρεπό εκείνη τη μέρα (μικρό όνομα), με τη σειρά που μπήκαν. Το script σβήνει τα
// δικά του γεγονότα της ημέρας και φτιάχνει νέα, κίτρινα: 14:00-15:00, 15:00-16:00, ...

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"sort"
	"strings"
	"sync"
	"time"
)

const repoStartHour = 14

var (
	repoMu      sync.Mutex
	repoPending = map[string]bool{}
	repoTimer   *time.Timer
	repoStatus  = map[string]string{} // URL → τελευταίο σφάλμα εγγραφής ("" = εντάξει)
	repoAt      = map[string]int64{}
)

// repoQueue: ημέρες που πρέπει να ξανασταλούν (με μικρή καθυστέρηση, για να μαζευτούν πολλές αλλαγές μαζί)
func repoQueue(dates ...string) {
	repoMu.Lock()
	defer repoMu.Unlock()
	for _, d := range dates {
		if len(d) == 10 {
			repoPending[d] = true
		}
	}
	if len(repoPending) == 0 {
		return
	}
	if repoTimer != nil {
		repoTimer.Stop()
	}
	repoTimer = time.AfterFunc(3*time.Second, repoFlush)
}

// ημερομηνία από το id του προγράμματος: <cid>_<YYYY-MM-DD>
func schedDate(id string) string {
	if i := strings.LastIndex(id, "_"); i >= 0 && len(id)-i-1 == 10 {
		return id[i+1:]
	}
	return ""
}

func firstName(name string) string {
	if i := strings.Index(name, "("); i >= 0 { // χαϊδευτικό σε παρένθεση: «Μυρτάι Αρμάντο (Γιώργος)» → Γιώργος
		if j := strings.Index(name[i:], ")"); j > 1 {
			if n := strings.TrimSpace(name[i+1 : i+j]); n != "" {
				return n
			}
		}
	}
	p := strings.Fields(name)
	if len(p) >= 2 {
		return p[1] // «Κατής Θεόδωρος» → Θεόδωρος
	}
	if len(p) == 1 {
		return p[0]
	}
	return ""
}

// repoNames: μικρά ονόματα όσων έχουν ρεπό την ημέρα d, με τη σειρά που μπήκε το ρεπό
func repoNames(d string) []string {
	type x struct {
		name string
		at   float64
		id   string
	}
	var l []x
	mu.RLock()
	for id, s := range db.Colls["sched"] {
		if sv(s, "date") != d {
			continue
		}
		items, _ := s["items"].([]any)
		off := false
		for _, it := range items {
			if m, _ := it.(map[string]any); m != nil && sv(m, "t") == "off" {
				off = true
			}
		}
		if !off {
			continue
		}
		c := db.Colls["crew"][sv(s, "cid")]
		if c == nil {
			continue
		}
		at, _ := s["createdAt"].(float64)
		n := strings.TrimSpace(sv(c, "calName"))
		if n == "" {
			n = firstName(sv(c, "name"))
		}
		l = append(l, x{n, at, id})
	}
	mu.RUnlock()
	sort.Slice(l, func(i, j int) bool {
		if l[i].at != l[j].at {
			return l[i].at < l[j].at
		}
		return l[i].id < l[j].id
	})
	out := make([]string, 0, len(l))
	for _, v := range l {
		out = append(out, v.name)
	}
	return out
}

func repoFlush() {
	repoMu.Lock()
	var dates []string
	for d := range repoPending {
		dates = append(dates, d)
	}
	repoPending = map[string]bool{}
	repoMu.Unlock()
	sort.Strings(dates)
	calMu.RLock()
	var urls []string
	for _, f := range calCfg.Feeds {
		if isGAS(f.URL) {
			urls = append(urls, f.URL)
		}
	}
	calMu.RUnlock()
	if len(urls) == 0 || len(dates) == 0 {
		return
	}
	// ανά 6 ημέρες σε κάθε κλήση (το Google αργεί όταν φτιάχνει πολλά γεγονότα μαζί)
	var bodies [][]byte
	for i := 0; i < len(dates); i += 6 {
		days := []map[string]any{}
		for _, d := range dates[i:min(i+6, len(dates))] {
			names := repoNames(d)
			step := 60 // πάνω από 5 ρεπό την ημέρα: ανά μισή ώρα
			if len(names) > 5 {
				step = 30
			}
			days = append(days, map[string]any{"date": d, "names": names, "step": step})
		}
		b, _ := json.Marshal(map[string]any{"action": "repo", "start": repoStartHour, "days": days})
		bodies = append(bodies, b)
	}
	for _, u := range urls {
		var err error
		for _, body := range bodies {
			if err = repoPost(u, body); err != nil {
				break
			}
		}
		repoMu.Lock()
		if err != nil {
			repoStatus[u] = err.Error()
			log.Println("ημερολόγιο (ρεπό):", err)
		} else {
			repoStatus[u] = ""
		}
		repoAt[u] = time.Now().UnixMilli()
		repoMu.Unlock()
	}
}

func repoPost(u string, body []byte) error {
	res, err := calHTTP.Post(u, "application/json", bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("δεν υπάρχει σύνδεση με το Google")
	}
	defer res.Body.Close()
	var out struct {
		OK    bool   `json:"ok"`
		Error string `json:"error"`
	}
	b := make([]byte, 0, 4096)
	buf := make([]byte, 4096)
	for len(b) < 200000 {
		n, e := res.Body.Read(buf)
		b = append(b, buf[:n]...)
		if e != nil {
			break
		}
	}
	if json.Unmarshal(b, &out) != nil {
		return fmt.Errorf("το Apps Script δεν υποστηρίζει ακόμα την εγγραφή ρεπό (χρειάζεται ο νέος κώδικας και νέα έκδοση)")
	}
	if !out.OK {
		if out.Error == "" {
			out.Error = "άγνωστο σφάλμα"
		}
		return fmt.Errorf("Apps Script: %s", out.Error)
	}
	return nil
}

// repoSyncFuture: όλες οι μελλοντικές ημέρες που έχουν ρεπό (π.χ. μετά από αλλαγή ρυθμίσεων)
func repoSyncFuture() {
	today := time.Now().In(athens).Format("2006-01-02")
	var ds []string
	mu.RLock()
	for _, s := range db.Colls["sched"] {
		if d := sv(s, "date"); d >= today {
			ds = append(ds, d)
		}
	}
	mu.RUnlock()
	repoQueue(ds...)
}

func repoStatusFor(u string) (string, int64) {
	repoMu.Lock()
	defer repoMu.Unlock()
	return repoStatus[u], repoAt[u]
}
