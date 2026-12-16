package main

// The website's TypeScript engine (web/src/engine) is checked against vectors that THIS tool makes.
// web/src/engine/vectors.json is committed. `go test` fails when the file differs from what the tool
// produces now; regenerate it with
//
//	WEB_VECTORS=write go test -run TestWebVectors .
//
// Only the public test phrases of vectors.go are used.

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
	"github.com/gnolang/gno/tm2/pkg/std"
)

type wvAccount struct {
	Index    uint32 `json:"index"`
	Address  string `json:"address"`
	Pub33    string `json:"pub33"`
	Priv32   string `json:"priv32"`
	Xpub33   string `json:"xpub33"`
	Xchain32 string `json:"xchain32"`
	CoinK32  string `json:"coinK32"`
	CoinC32  string `json:"coinC32"`
}

func wvAcct(t *testing.T, acct, idx uint32) wvAccount {
	t.Helper()
	k, err := derive(vecOwnerWords, acct, idx)
	if err != nil {
		t.Fatal(err)
	}
	return wvAccount{Index: idx, Address: k.Addr, Pub33: hx(k.PubLeaf), Priv32: hx(k.Leaf.k[:]), Xpub33: hx(k.XPub), Xchain32: hx(k.XChain),
		CoinK32: hx(k.Coin.k[:]), CoinC32: hx(k.Coin.c[:])}
}

func buildWebVectors(t *testing.T) []byte {
	t.Helper()
	// after the second review the keys depend on the account address and the epoch: roots A are the words A of
	// the owner at epoch 0, roots B are the words B of the same owner at epoch 1 (the rotation)
	owner, _ := derive(vecOwnerWords, 0, 0)
	seedA := mustSeed(t, vecRecA)
	recA, err := newLamport(seedA, owner.Addr, 0)
	if err != nil {
		t.Fatal(err)
	}
	recB, err := newLamport(mustSeed(t, vecRecB), owner.Addr, 1)
	if err != nil {
		t.Fatal(err)
	}
	salt := bytes.Repeat([]byte{0x42}, 32)
	h := commitHashXpub(owner.Addr, recA.RootSha, recA.RootKec, salt, owner.XPub, owner.XChain)
	hAnc := commitHashAncestor(owner.Addr, recA.RootSha, recA.RootKec, salt, owner.Coin.k[:], owner.Coin.c[:])

	const chain = "onyx-1"
	registry := realmPath(deployer, "coalseal")
	vault := realmPath(deployer, "coalvault")
	tips := realmPath(deployer, "coaltips")
	fresh := "g1veex2umgta047h6lta047h6lta047h6lthkk3k"

	sign := func(l *Lamport, consumer, addr string, epoch, leaf int, payload string) (string, []byte) {
		msg := authMessage(chain, registry, consumer, addr, hx(l.RootSha), hx(l.RootKec), epoch, leaf, payload)
		p, err := l.Sign(leaf, []byte(msg))
		if err != nil {
			t.Fatal(err)
		}
		if !lamportVerify([]byte(msg), leaf, p, l.RootSha, l.RootKec) {
			t.Fatal("self check")
		}
		return msg, p
	}

	type samp struct {
		Tree    string `json:"tree"`
		Leaf    int    `json:"leaf"`
		El      int    `json:"el"`
		Secret  string `json:"secret"`
		Element string `json:"element"`
	}
	var samples []samp
	for _, s := range [][3]int{{0, 0, 0}, {0, 7, 301}, {1, 63, 511}, {1, 37, 2}} {
		kec := s[0] == 1
		sec := secret(seedA, owner.Addr, 0, kec, s[1], s[2])
		samples = append(samples, samp{treeName(kec), s[1], s[2], hx(sec), hx(hashOf(kec)(sec))})
	}

	spendMsg, spendProof := sign(recA, vault, owner.Addr, 0, 3, spendPayload(fresh, 2_500_000))
	tipsMsg, tipsProof := sign(recA, tips, owner.Addr, 0, 5, withdrawPayload(fresh, 7))
	rotMsg, rotProof := sign(recA, registry, owner.Addr, 0, rotateLeaf, rotatePayload(hx(recB.RootSha), hx(recB.RootKec)))
	afterMsg, afterProof := sign(recB, vault, owner.Addr, 1, 0, spendPayload(fresh, 9))

	// a small signed transaction, byte for byte what gno's own encoder makes (see send_test.go)
	smallArgs := []string{"a", "b c", "12"}
	const smallGas = int64(150_000_000)
	const smallFee = "300010ugnot" // the fee this vector was made with; the tool's own fee formula is tested in net_test.go
	smallTx, err := signedCall(owner.Leaf.k, chain, 5, 7, vault, "Spend", smallArgs, smallGas, smallFee)
	if err != nil {
		t.Fatal(err)
	}
	var pk secp256k1.PrivKeySecp256k1
	copy(pk[:], owner.Leaf.k[:])
	fee, _ := std.ParseCoin(smallFee)
	stx := std.Tx{Msgs: []std.Msg{msgCall{Caller: pk.PubKey().Address(), PkgPath: vault, Func: "Spend", Args: smallArgs}}, Fee: std.NewFee(smallGas, fee)}
	sb, err := stx.GetSignBytesLegacy(chain, 5, 7)
	if err != nil {
		t.Fatal(err)
	}

	type call struct {
		Fn   string   `json:"fn"`
		Args []string `json:"args"`
	}
	v := map[string]any{
		"wallet": map[string]any{
			"mnemonic": vecOwnerWords,
			"accounts": []wvAccount{wvAcct(t, 0, 0), wvAcct(t, 0, 1), wvAcct(t, 0, 7)},
			"account1": wvAcct(t, 1, 0),
		},
		"recovery": map[string]any{
			"words": vecRecA, "seed": hx(seedA), "rootSha": hx(recA.RootSha), "rootKec": hx(recA.RootKec), "samples": samples,
			"otherWords": vecRecB, "otherRootSha": hx(recB.RootSha), "otherRootKec": hx(recB.RootKec),
			// 24 words from the list whose BIP-39 checksum is wrong (the last word is a real word)
			"badChecksum": "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon",
		},
		"commit": map[string]any{"address": owner.Addr, "salt": hx(salt), "h": hx(h), "hAncestor": hx(hAnc)},
		"calls": map[string]call{
			"sealKey":   {"SealWithKey", []string{hx(recA.RootSha), hx(recA.RootKec)}},
			"commit":    {"Commit", []string{hx(h)}},
			"sealXpub":  {"SealWithXpub", []string{owner.Addr, hx(owner.XPub), hx(owner.XChain), "0", hx(recA.RootSha), hx(recA.RootKec), hx(salt)}},
			"escalate":  {"Escalate", []string{owner.Addr, hx(owner.Coin.k[:]), hx(owner.Coin.c[:]), "0", "0", hx(recA.RootSha), hx(recA.RootKec), hx(salt)}},
			"spendArgs": {"Spend", []string{owner.Addr, fresh, "2500000", "3", b64(spendProof)}},
			"tipsArgs":  {"Withdraw", []string{owner.Addr, fresh, "7", "5", b64(tipsProof)}},
			"rotate":    {"Rotate", []string{owner.Addr, hx(recB.RootSha), hx(recB.RootKec), strconv.Itoa(rotateLeaf), b64(rotProof)}},
		},
		"authorize": map[string]any{
			"chainId": chain, "registry": registry, "vault": vault, "tips": tips, "addr": owner.Addr, "fresh": fresh,
			"spend":  map[string]any{"leaf": 3, "epoch": 0, "payload": spendPayload(fresh, 2_500_000), "message": spendMsg, "proofSha256": hx(shaH(spendProof))},
			"tips_":  map[string]any{"leaf": 5, "epoch": 0, "payload": withdrawPayload(fresh, 7), "message": tipsMsg, "proofSha256": hx(shaH(tipsProof))},
			"rotate": map[string]any{"leaf": rotateLeaf, "epoch": 0, "payload": rotatePayload(hx(recB.RootSha), hx(recB.RootKec)), "message": rotMsg, "proofSha256": hx(shaH(rotProof))},
			// signed by the NEW roots after the rotation: epoch 1
			"afterRotate": map[string]any{"leaf": 0, "epoch": 1, "payload": spendPayload(fresh, 9), "message": afterMsg, "proofSha256": hx(shaH(afterProof))},
		},
		"smallTx": map[string]any{
			"chainId": chain, "accountNumber": 5, "sequence": 7, "gas": smallGas, "feeUgnot": smallFee, "pkg": vault, "fn": "Spend", "args": smallArgs,
			"signBytes": string(sb), "txHex": hex.EncodeToString(smallTx),
		},
		"proofLen": lProofLen,
		"leaves":   lLeaves,
	}
	out, err := json.MarshalIndent(v, "", " ")
	if err != nil {
		t.Fatal(err)
	}
	return append(out, '\n')
}

func mustSeed(t *testing.T, words string) []byte {
	t.Helper()
	s, err := recoverySeed(words)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestWebVectors(t *testing.T) {
	got := buildWebVectors(t)
	path := filepath.Join("..", "..", "web", "src", "engine", "vectors.json")
	if os.Getenv("WEB_VECTORS") == "write" {
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Log("wrote " + path + " (" + strconv.Itoa(len(got)) + " bytes)")
		return
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Skip("no web/ directory next to the tool; nothing to compare")
	}
	if string(want) != string(got) {
		t.Fatal("web/src/engine/vectors.json is out of date: run WEB_VECTORS=write go test -run TestWebVectors .")
	}
}

