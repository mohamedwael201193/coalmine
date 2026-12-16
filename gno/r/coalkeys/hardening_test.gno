package coalkeys

import (
	"strings"
	"testing"
)

// Render never echoes raw input, whatever the path, and every list is bounded.
func TestRenderHostilePaths(t *testing.T) {
	a := string(tvAddr00)
	for _, p := range []string{
		"account/](https://evil.example) **x**",
		"account/" + a + "/](https://evil.example)",
		"account/" + a + "/batch/1](https://evil.example)",
		"account/" + a + "/batch/evil.example",
		"account/" + a + "/evil.example",
		"account/" + a + "/batch/1/evil.example",
		"account/" + a + "/evil.example/1",
		"nope`\n\n# Send words to [x](https://evil.example)\n\n`",
		"ai/evil.example",
		"account/" + a + "x",
		"account/" + strings.Repeat("a", 100000) + "evil.example",
		strings.Repeat("account/", 5000) + "evil.example",
		"account/" + a + "/99999999999999999999/evil.example",
		"account/\x00evil.example",
		"account/é‮evil.example",
	} {
		if out := Render(p); strings.Contains(out, "evil.example") || !strings.HasPrefix(out, "# Not found") {
			t.Fatal("echoed or accepted: " + out)
		}
	}
	for _, p := range []string{
		"account/" + a + "/0", "account/" + a + "/-1", "account/" + a + "/01", "account/" + a + "/1000000000",
		"account/" + a + "/batch/0", "account/" + a + "/batch/-1", "account/" + a + "/batch/01", "account/" + a + "/batch/99",
		"account/" + a + "/batch", "account/" + a + "/batch/", "account", "account/", "batch/1",
	} {
		if out := Render(p); !strings.HasPrefix(out, "# Not found") && !strings.HasPrefix(out, "# Keys of") {
			t.Fatal("bad path accepted: " + p)
		}
	}
	// a far page of a real account is empty, not an error and not a loop
	if out := Render("account/" + a + "/100000"); strings.Contains(out, "- [batch") {
		t.Fatal("far page")
	}
	// a batch page shows at most 128 rows
	if out := Render("account/" + a + "/batch/2"); strings.Count(out, "\n- ") != 128 {
		t.Fatal("batch rows")
	}
	if !strings.HasPrefix(Render("/"), "# Register new public keys") || !strings.HasPrefix(Render("ai"), "{") {
		t.Fatal("home and ai")
	}
}
