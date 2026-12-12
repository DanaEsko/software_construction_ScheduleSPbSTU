package main

import (
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

func TestHashPassword(t *testing.T) {
	password := "SecurePass123!"
	hash, err := hashPassword(password)
	if err != nil {
		t.Fatalf("hashPassword failed: %v", err)
	}
	if hash == password {
		t.Error("hash should not be equal to plain password")
	}
	// Проверяем, что хеш валиден
	err = bcrypt.CompareHashAndPassword([]byte(hash), []byte(password))
	if err != nil {
		t.Errorf("CompareHashAndPassword failed: %v", err)
	}
}

func TestMakeAndParseToken(t *testing.T) {
	userID := "test-user-123"
	tokenStr, err := makeToken(userID)
	if err != nil {
		t.Fatalf("makeToken failed: %v", err)
	}

	token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
		return jwtSecret(), nil
	}, jwt.WithValidMethods([]string{"HS256"}))

	if err != nil {
		t.Fatalf("jwt.Parse failed: %v", err)
	}
	if !token.Valid {
		t.Error("token should be valid")
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		t.Fatal("claims should be MapClaims")
	}
	if claims["sub"] != userID {
		t.Errorf("expected sub %s, got %v", userID, claims["sub"])
	}

	exp, ok := claims["exp"].(float64)
	if !ok {
		t.Fatal("exp claim missing or invalid type")
	}
	expTime := time.Unix(int64(exp), 0)
	if time.Until(expTime) < 23*time.Hour {
		t.Error("token expiration should be around 24 hours")
	}
}
