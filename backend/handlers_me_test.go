package main

import (
	"strings"
	"testing"
)

func TestNormalizeFullName(t *testing.T) {
	cases := []struct {
		name    string
		in      string
		want    string
		wantErr bool
	}{
		{"обычное ФИО", "Иванов Иван Иванович", "Иванов Иван Иванович", false},
		{"лишние пробелы по краям и внутри", "  Иванов   Иван \t Иванович  ", "Иванов Иван Иванович", false},
		{"перенос строки превращается в пробел", "Иванов\nИван", "Иванов Иван", false},
		{"пустое допустимо", "", "", false},
		{"только пробелы -> пусто", "   ", "", false},
		{"латиница и дефис", "Петров-Водкин Kuzma", "Петров-Водкин Kuzma", false},
		{"ровно 100 символов", strings.Repeat("я", 100), strings.Repeat("я", 100), false},
		{"101 символ", strings.Repeat("я", 101), "", true},
		{"управляющий символ", "Иванов\x00Иван", "", true},
	}
	for _, c := range cases {
		got, err := normalizeFullName(c.in)
		if (err != nil) != c.wantErr {
			t.Errorf("%s: err=%v, wantErr=%v", c.name, err, c.wantErr)
			continue
		}
		if got != c.want {
			t.Errorf("%s: получили %q, ожидали %q", c.name, got, c.want)
		}
	}
}
