package sealednote

import (
	"encoding/hex"
	"strings"
	"testing"

	"gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/sealcore"
	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"
)

const (
	registry = "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"
	consumer = "gno.land/r/example/sealednote"
	owner    = address("g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh")
	relayer  = address("g1wfjkcctev4e97h6lta047h6lta047h6lyh98u9")
)

var sg = newSigner("sealednote-owner", 0, 1)

func hx(b []byte) string { return hex.EncodeToString(b) }

func sign(text string, leaf int) []byte {
	msg := sealcore.AuthMessage("dev", registry, consumer, owner, hx(sg.rootSha), hx(sg.rootKec), 0, leaf, SetPayload(text))
	return sg.Sign([]byte(msg), leaf)
}

// revive is the Gno builtin that runs fn and returns what aborted it (nil if nothing did).
func abortsWith(t *testing.T, want string, fn func()) {
	t.Helper()
	r := revive(fn)
	msg := ""
	switch x := r.(type) {
	case string:
		msg = x
	case error:
		msg = x.Error()
	}
	if r == nil || !strings.Contains(msg, want) {
		t.Fatal("want abort containing '" + want + "', got '" + msg + "'")
	}
}

func TestNoSealNoWrite(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(relayer))
	abortsWith(t, "not sealed", func() { Set(cross(cur), owner, 0, "hi", sign("hi", 0)) }) // the registry refuses an unsealed address
	if Note(owner) != "" {
		t.Fatal("unsealed address must not write")
	}
}

func TestSealThenSignatureWorksOnce(cur realm, t *testing.T) {
	// 1. the owner seals the account: one transaction from the wallet
	testing.SetOriginCaller(owner)
	testing.SetRealm(testing.NewUserRealm(owner))
	coalseal.SealWithKey(cross(cur), hx(sg.rootSha), hx(sg.rootKec))
	testing.SkipHeights(100) // past the seal window, so the seal is final
	// 2. anyone relays a valid signature: accepted
	good := sign("hello", 0)
	testing.SetOriginCaller(relayer)
	testing.SetRealm(testing.NewUserRealm(relayer))
	Set(cross(cur), owner, 0, "hello", good)
	if Note(owner) != "hello" {
		t.Fatal("valid signature must write")
	}
	// 3. replay of the same one-time leaf is refused
	abortsWith(t, "already used", func() { Set(cross(cur), owner, 0, "hello", good) })
	// 4. a signature for other text is refused (fresh leaf, wrong payload)
	abortsWith(t, "rejected", func() { Set(cross(cur), owner, 1, "evil", sign("hello", 1)) })
	if Note(owner) != "hello" {
		t.Fatal("note changed by a refused call")
	}
}
