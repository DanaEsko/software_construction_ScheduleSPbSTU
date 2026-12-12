package main

import "testing"

func TestValidateRuzPayload(t *testing.T) {
	cases := []struct {
		name string
		body string
		ok   bool
	}{
		{"нормальное расписание", `{"week":{"date_start":"2026.10.05"},"days":[{"date":"2026-10-05","lessons":[]}]}`, true},
		{"неделя без пар", `{"days":[]}`, true},
		{"ошибка в теле", `{"error":true,"text":"Group not found"}`, false},
		{"ошибка с пробелами", `{"error" :  true ,"text":"x"}`, false},
		{"error=false не ошибка", `{"error":false,"days":[]}`, true},
		{"HTML вместо JSON", `<html><body>502</body></html>`, false},
		{"пустое тело", ``, false},
		{"массив, а не объект", `[1,2,3]`, false},
	}
	for _, c := range cases {
		err := validateRuzPayload([]byte(c.body))
		if (err == nil) != c.ok {
			t.Errorf("%s: ожидали ok=%v, получили err=%v", c.name, c.ok, err)
		}
	}
}
