package coalcanary3

import (
	"testing"
)

// The comparison used by the NUMS recipe: equal inputs are not "less than".
func TestLessThanEdges(t *testing.T) {
	a := []byte{1, 2, 3}
	if lessThan(a, []byte{1, 2, 3}) {
		t.Fatal("equal slices are not less")
	}
	if !lessThan(a, []byte{1, 2, 4}) || lessThan([]byte{1, 2, 4}, a) {
		t.Fatal("order")
	}
	p := append([]byte{}, fieldP...)
	if lessThan(p, fieldP) {
		t.Fatal("p is not below p")
	}
	p[31]--
	if !lessThan(p, fieldP) {
		t.Fatal("p-1 is below p")
	}
}

// VerifyRecipe must fail when ANY one of counter, key or address no longer matches.
func TestVerifyRecipeNeedsAllThree(t *testing.T) {
	if !VerifyRecipe() {
		t.Fatal("baseline")
	}
	c, p, a := s1Ctr, s1Pub, s1Addr
	defer func() { s1Ctr, s1Pub, s1Addr = c, p, a }()

	s1Ctr = c + 1
	if VerifyRecipe() {
		t.Fatal("a wrong counter must fail")
	}
	s1Ctr = c

	s1Pub = append([]byte{}, p...)
	s1Pub[5] ^= 1
	if VerifyRecipe() {
		t.Fatal("a wrong key must fail")
	}
	s1Pub = p

	s1Addr = address("g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh")
	if VerifyRecipe() {
		t.Fatal("a wrong address must fail")
	}
	s1Addr = a
	if !VerifyRecipe() {
		t.Fatal("restored")
	}
}

// gnot formatting: fractional padding to 6 digits, trailing zeros trimmed, whole numbers without a dot.
func TestGnotFormat(t *testing.T) {
	cases := map[int64]string{
		0:          "0 GNOT",
		1:          "0.000001 GNOT",
		1000000:    "1 GNOT",
		2000000:    "2 GNOT",
		1000001:    "1.000001 GNOT",
		1234567:    "1.234567 GNOT",
		2500000:    "2.5 GNOT",
		10000000:   "10 GNOT",
		100000:     "0.1 GNOT",
		1500000:    "1.5 GNOT",
		123456789:  "123.456789 GNOT",
		1000000000: "1000 GNOT",
	}
	for in, want := range cases {
		if got := gnot(in); got != want {
			t.Fatal("gnot(" + itoa(in) + ") = " + got + ", want " + want)
		}
	}
}

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}
