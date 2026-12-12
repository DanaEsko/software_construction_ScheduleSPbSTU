package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestParseRuzGroups(t *testing.T) {
	cases := []struct {
		name    string
		body    string
		wantLen int
		wantErr bool
	}{
		{"объект с groups", `{"groups":[{"id":35376,"name":"3530901/10001","faculty":{"id":125,"name":"Институт"}}]}`, 1, false},
		{"просто массив", `[{"id":1,"name":"111/222"},{"id":2,"name":"333/444"}]`, 2, false},
		{"группа без института", `{"groups":[{"id":5,"name":"555/666"}]}`, 1, false},
		{"пустой результат", `{"groups":[]}`, 0, false},
		{"мусорные записи отбрасываются", `{"groups":[{"id":0,"name":"x"},{"id":7,"name":"  "},{"id":8,"name":"ok"}]}`, 1, false},
		{"ошибка в теле", `{"error":true,"text":"nope"}`, 0, true},
		{"HTML вместо JSON", `<html>502</html>`, 0, true},
		{"пустое тело", ``, 0, true},
	}
	for _, c := range cases {
		got, err := parseRuzGroups([]byte(c.body))
		if (err != nil) != c.wantErr {
			t.Errorf("%s: err=%v, wantErr=%v", c.name, err, c.wantErr)
			continue
		}
		if len(got) != c.wantLen {
			t.Errorf("%s: получили %d групп, ожидали %d", c.name, len(got), c.wantLen)
		}
	}
}

func TestParseRuzGroupsFields(t *testing.T) {
	got, err := parseRuzGroups([]byte(`{"groups":[{"id":35376,"name":" 3530901/10001 ","faculty":{"id":125,"name":"ИКНК"}}]}`))
	if err != nil || len(got) != 1 {
		t.Fatalf("err=%v, len=%d", err, len(got))
	}
	g := got[0]
	if g.ID != 35376 || g.Name != "3530901/10001" || g.FacultyID != 125 || g.FacultyName != "ИКНК" {
		t.Errorf("неверно разобрана группа: %+v", g)
	}
}

func TestSearchGroupsInRuz(t *testing.T) {
	var gotQuery string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/search/groups" {
			http.NotFound(w, r)
			return
		}
		gotQuery = r.URL.Query().Get("q")
		w.Write([]byte(`{"groups":[{"id":35376,"name":"3530901/10001","faculty":{"id":1,"name":"Инст"}}]}`))
	}))
	defer srv.Close()

	old := ruzBaseURL
	ruzBaseURL = srv.URL
	defer func() { ruzBaseURL = old }()

	got, err := searchGroupsInRuz("3530901/10001")
	if err != nil || len(got) != 1 || got[0].ID != 35376 {
		t.Fatalf("got=%+v err=%v", got, err)
	}
	if gotQuery != "3530901/10001" {
		t.Errorf("слэш в запросе потерялся: q=%q", gotQuery)
	}
}

func TestSearchGroupsInRuz_ServerError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer srv.Close()

	old := ruzBaseURL
	ruzBaseURL = srv.URL
	defer func() { ruzBaseURL = old }()

	if _, err := searchGroupsInRuz("123"); err == nil {
		t.Error("ожидали ошибку при ответе 502")
	}
}

func TestSortExactFirst(t *testing.T) {
	in := []groupDTO{{ID: 1, Name: "5130904/40101"}, {ID: 2, Name: "5130904/40108"}, {ID: 3, Name: "5130904/40109"}}
	out := sortExactFirst(in, "5130904/40108")
	if len(out) != 3 || out[0].ID != 2 {
		t.Errorf("точное совпадение должно быть первым: %+v", out)
	}
}

func TestLikePrefixPattern(t *testing.T) {
	if got := likePrefixPattern("51%_x"); got != `51\%\_x%` {
		t.Errorf("спецсимволы LIKE не экранированы: %q", got)
	}
}
