package main

// Cross-language vectors for the TypeScript engine in web/src/engine. Run:
//
//	VECTORS_OUT=../../web/src/engine/vectors.json go test -run TestWriteEngineVectors
//
// The public BIP-39 test mnemonic is used, so nothing here is secret.

import (
	"encoding/hex"
	"encoding/json"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/gnolang/gno/tm2/pkg/amino"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
	"github.com/gnolang/gno/tm2/pkg/std"
)

func TestWriteEngineVectors(t *testing.T) {
	out := os.Getenv("VECTORS_OUT")
	if out == "" {
		t.Skip("set VECTORS_OUT to write the vectors")
	}
	v := map[string]any{"mnemonic": testMnemonic}
	salt := strings.Repeat("01", 32)
	saltB := mustHex(salt)

	var accts []map[string]string
	for _, idx := range []uint32{0, 1, 7} {
		k, err := derive(testMnemonic, 0, idx)
		if err != nil {
			t.Fatal(err)
		}
		l := newLamport(k.lamportSeed)
		h := commitHash(k.Addr, l.RootSha, l.RootKec, saltB, k.XPub, k.XChain)
		accts = append(accts, map[string]string{
			"index": strconv.Itoa(int(idx)), "address": k.Addr, "pub33": hx(k.PubLeaf), "priv32": hx(k.Leaf.k[:]),
			"xpub33": hx(k.XPub), "xchain32": hx(k.XChain), "coinK32": hx(k.Coin.k[:]), "coinC32": hx(k.Coin.c[:]),
			"lamportSeed": hx(k.lamportSeed[:]), "rootSha": hx(l.RootSha), "rootKec": hx(l.RootKec),
			"salt": salt, "commitHash": hx(h),
		})
	}
	v["accounts"] = accts

	// Account 1 is covered once too: another hardened branch.
	k1, err := derive(testMnemonic, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	v["account1"] = map[string]string{"address": k1.Addr, "xpub33": hx(k1.XPub), "xchain32": hx(k1.XChain)}

	// Lamport signature over an authorize message, leaf 3.
	k, _ := derive(testMnemonic, 0, 0)
	l := newLamport(k.lamportSeed)
	c := common{owner: deployer, qrc: "coalqrc", realm: "coalmine3", chainID: "onyx-1"}
	msg := authMessage(c.chainID, c.qrcPkg(), c.pkg(), k.Addr, 3, "spend:"+accts[1]["address"]+":1500000")
	sig, err := l.Sign(3, []byte(msg))
	if err != nil {
		t.Fatal(err)
	}
	v["lamport"] = map[string]string{
		"message": msg, "leaf": "3", "sig": hx(sig.Sig), "other": hx(sig.Other), "pathSha": hx(sig.PathSha), "pathKec": hx(sig.PathKec),
	}

	// SpendLamport call args and the signed tx (account 0 index 0 pays the fee).
	fn, args, smsg, err := spendCall(&c, k, accts[1]["address"], 1_500_000, 3)
	if err != nil {
		t.Fatal(err)
	}
	tx, err := buildSignedCall(k.Leaf.k, "onyx-1", 12, 34, c.pkg(), fn, args, 400_000_000)
	if err != nil {
		t.Fatal(err)
	}
	v["spend"] = map[string]any{"fn": fn, "message": smsg, "args": args, "gas": 400000000, "accountNumber": 12, "sequence": 34, "txHex": hex.EncodeToString(tx)}

	// Small call tx with a fixed vector, plus the exact sign bytes.
	small := []string{"a", "b c", "12"}
	stx, err := buildSignedCall(k.Leaf.k, "onyx-1", 5, 7, realmPath(deployer, "coaldrill3"), "SpendLamport", small, 700_000_000)
	if err != nil {
		t.Fatal(err)
	}
	fee, _ := std.ParseCoin(feeFor(700_000_000))
	var pk secp256k1.PrivKeySecp256k1
	copy(pk[:], k.Leaf.k[:])
	tt := std.Tx{Msgs: []std.Msg{msgCall{Caller: pk.PubKey().Address(), PkgPath: realmPath(deployer, "coaldrill3"), Func: "SpendLamport", Args: small}}, Fee: std.NewFee(700_000_000, fee)}
	sb, err := tt.GetSignBytesLegacy("onyx-1", 5, 7)
	if err != nil {
		t.Fatal(err)
	}
	var back std.Tx
	if err := amino.Unmarshal(stx, &back); err != nil {
		t.Fatal(err)
	}
	v["smallTx"] = map[string]any{"pkg": realmPath(deployer, "coaldrill3"), "fn": "SpendLamport", "args": small, "gas": 700000000, "feeUgnot": feeFor(700_000_000), "accountNumber": 5, "sequence": 7, "signBytes": string(sb), "txHex": hex.EncodeToString(stx)}

	// Attempt signature (published drill key flow): message + raw secp256k1 signature.
	am := attemptMessage("onyx-1", k.Addr, accts[1]["address"], 1_000_000, 7)
	asig, err := signRaw(k.Leaf.k, []byte(am))
	if err != nil {
		t.Fatal(err)
	}
	v["attempt"] = map[string]string{"message": am, "sig64": hx(asig)}

	// Seal and Escalate argument lists for salt = 0x01*32 (what the tool prints with --json).
	cs := common{owner: deployer, qrc: "coalqrc", chainID: "onyx-1"}
	sealArgs := []string{k.Addr, hx(k.XPub), hx(k.XChain), "0", hx(l.RootSha), hx(l.RootKec), salt}
	escArgs := []string{k.Addr, hx(k.Coin.k[:]), hx(k.Coin.c[:]), "0", "0", hx(l.RootSha), hx(l.RootKec), salt}
	v["calls"] = map[string]any{"qrc": cs.qrcPkg(), "commit": []string{accts[0]["commitHash"]}, "seal": sealArgs, "escalate": escArgs}

	b, _ := json.MarshalIndent(v, "", " ")
	if err := os.WriteFile(out, b, 0o644); err != nil {
		t.Fatal(err)
	}
}
