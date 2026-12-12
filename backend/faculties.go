package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type facultyDTO struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

func parseFaculties(body []byte) ([]facultyDTO, error) {
	type rawFac struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	}
	var arr []rawFac
	if err := json.Unmarshal(body, &arr); err == nil && len(arr) > 0 {
		out := make([]facultyDTO, 0, len(arr))
		for _, f := range arr {
			if f.ID > 0 && strings.TrimSpace(f.Name) != "" {
				out = append(out, facultyDTO{ID: f.ID, Name: strings.TrimSpace(f.Name)})
			}
		}
		return out, nil
	}

	var obj struct {
		Faculties []rawFac `json:"faculties"`
	}
	if err := json.Unmarshal(body, &obj); err != nil {
		return nil, err
	}
	out := make([]facultyDTO, 0, len(obj.Faculties))
	for _, f := range obj.Faculties {
		if f.ID > 0 && strings.TrimSpace(f.Name) != "" {
			out = append(out, facultyDTO{ID: f.ID, Name: strings.TrimSpace(f.Name)})
		}
	}
	return out, nil
}

// GET /faculties
func getFacultiesHandler(w http.ResponseWriter, r *http.Request) {
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(ruzBaseURL + "/faculties")
	if err == nil && resp.StatusCode == http.StatusOK {
		defer resp.Body.Close()
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if readErr == nil {
			if list, parseErr := parseFaculties(body); parseErr == nil && len(list) > 0 {
				writeJSON(w, http.StatusOK, list)
				return
			}
		}
	} else if err == nil {
		resp.Body.Close()
	}

	if !requireDB(w) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	rows, dbErr := db.Query(ctx, `
		SELECT DISTINCT faculty_id, faculty_name
		FROM groups
		WHERE faculty_id <> 0 AND faculty_name <> ''
		ORDER BY faculty_name`)
	if dbErr != nil {
		log.Printf("select faculties fallback error: %v", dbErr)
		writeError(w, http.StatusServiceUnavailable, "external_api_error", "faculties unavailable")
		return
	}
	defer rows.Close()

	list := []facultyDTO{}
	for rows.Next() {
		var f facultyDTO
		if err := rows.Scan(&f.ID, &f.Name); err != nil {
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		list = append(list, f)
	}
	w.Header().Set("X-Cache-Status", "stale-error")
	writeJSON(w, http.StatusOK, list)
}

// GET /faculties/{id}/groups
func getFacultyGroupsHandler(w http.ResponseWriter, r *http.Request) {
	rawID := strings.TrimSpace(r.PathValue("id"))
	facID, err := strconv.Atoi(rawID)
	if err != nil || facID <= 0 {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid faculty id")
		return
	}

	client := &http.Client{Timeout: 5 * time.Second}
	u := fmt.Sprintf("%s/faculties/%d/groups", ruzBaseURL, facID)
	resp, err := client.Get(u)
	if err == nil && resp.StatusCode == http.StatusOK {
		defer resp.Body.Close()
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if readErr == nil {
			if groups, parseErr := parseRuzGroups(body); parseErr == nil {
				saveGroups(groups)
				writeJSON(w, http.StatusOK, groups)
				return
			}
		}
	} else if err == nil {
		resp.Body.Close()
	}

	if !requireDB(w) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	rows, dbErr := db.Query(ctx, `
		SELECT id, name, faculty_id, faculty_name
		FROM groups WHERE faculty_id = $1 ORDER BY name`, facID)
	if dbErr != nil {
		writeError(w, http.StatusServiceUnavailable, "external_api_error", "faculty groups unavailable")
		return
	}
	defer rows.Close()

	groups := []groupDTO{}
	for rows.Next() {
		var g groupDTO
		if err := rows.Scan(&g.ID, &g.Name, &g.FacultyID, &g.FacultyName); err != nil {
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		groups = append(groups, g)
	}
	w.Header().Set("X-Cache-Status", "stale-error")
	writeJSON(w, http.StatusOK, groups)
}