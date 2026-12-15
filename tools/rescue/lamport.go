package main

import (
	"errors"
	"strconv"

	"golang.org/x/crypto/sha3"
)

// Dual-root Lamport format: gno/p/lamport/README.md.

func kec(b []byte) []byte { h := sha3.NewLegacyKeccak256(); h.Write(b); return h.Sum(nil) }

func lelem(x []byte) []byte { return kec(sha(x)) }

func lsk(seed []byte, leaf, j int) []byte {
	return sha([]byte("coalmine/lamport/sk"), seed, []byte{byte(leaf)}, []byte{byte(j >> 8), byte(j)})
}

func lpk(seed []byte, leaf int) []byte {
	pk := make([]byte, 0, 512*32)
	for j := 0; j < 512; j++ {
		pk = append(pk, lelem(lsk(seed, leaf, j))...)
	}
	return pk
}

func buildTree(h func([]byte) []byte, leaves [][]byte) [][][]byte {
	levels := [][][]byte{leaves}
	for len(leaves) > 1 {
		next := make([][]byte, len(leaves)/2)
		for i := range next {
			next[i] = h(append(append([]byte{1}, leaves[2*i]...), leaves[2*i+1]...))
		}
		levels = append(levels, next)
		leaves = next
	}
	return levels
}

// LamportKeys holds the two trees for one seed.
type LamportKeys struct {
	seed    []byte
	ts, tk  [][][]byte
	RootSha []byte
	RootKec []byte
}

func newLamport(seed [32]byte) *LamportKeys {
	var ls, lk [][]byte
	for i := 0; i < 64; i++ {
		pk := lpk(seed[:], i)
		ls = append(ls, sha([]byte{0}, pk))
		lk = append(lk, kec(append([]byte{0}, pk...)))
	}
	l := &LamportKeys{seed: seed[:], ts: buildTree(sha1h, ls), tk: buildTree(kec, lk)}
	l.RootSha = l.ts[len(l.ts)-1][0]
	l.RootKec = l.tk[len(l.tk)-1][0]
	return l
}

func sha1h(b []byte) []byte { return sha(b) }

// LamportSig is the argument set of SpendLamport (after addr,to,amount,leaf).
type LamportSig struct{ Sig, Other, PathSha, PathKec []byte }

// Sign signs msg with one-time leaf. The caller must never sign two messages with one leaf.
func (l *LamportKeys) Sign(leaf int, msg []byte) (*LamportSig, error) {
	if leaf < 0 || leaf >= 64 {
		return nil, errors.New("leaf must be 0..63")
	}
	d := kec(sha(msg))
	s := &LamportSig{}
	for i := 0; i < 256; i++ {
		b := int(d[i/8]>>(7-uint(i%8))) & 1
		s.Sig = append(s.Sig, lsk(l.seed, leaf, 2*i+b)...)
		s.Other = append(s.Other, lelem(lsk(l.seed, leaf, 2*i+1-b))...)
	}
	pos := leaf
	for lv := 0; lv < 6; lv++ {
		s.PathSha = append(s.PathSha, l.ts[lv][pos^1]...)
		s.PathKec = append(s.PathKec, l.tk[lv][pos^1]...)
		pos >>= 1
	}
	return s, nil
}

// Verify is a pure-Go mirror of p/lamport.Verify, used by tests and as a pre-flight check.
func lamportVerify(msg []byte, leaf int, s *LamportSig, rootSha, rootKec []byte) bool {
	if len(s.Sig) != 8192 || len(s.Other) != 8192 || len(s.PathSha) != 192 || len(s.PathKec) != 192 || leaf < 0 || leaf > 63 {
		return false
	}
	d := kec(sha(msg))
	pk := make([]byte, 512*32)
	for i := 0; i < 256; i++ {
		b := int(d[i/8]>>(7-uint(i%8))) & 1
		copy(pk[(2*i+b)*32:], lelem(s.Sig[i*32:(i+1)*32]))
		copy(pk[(2*i+1-b)*32:], s.Other[i*32:(i+1)*32])
	}
	hs, hk := sha([]byte{0}, pk), kec(append([]byte{0}, pk...))
	pos := leaf
	for lv := 0; lv < 6; lv++ {
		ps, pkc := s.PathSha[lv*32:(lv+1)*32], s.PathKec[lv*32:(lv+1)*32]
		if pos&1 == 1 {
			hs = sha([]byte{1}, ps, hs)
			hk = kec(append(append([]byte{1}, pkc...), hk...))
		} else {
			hs = sha([]byte{1}, hs, ps)
			hk = kec(append(append([]byte{1}, hk...), pkc...))
		}
		pos >>= 1
	}
	return string(hs) == string(rootSha) && string(hk) == string(rootKec)
}

// authMessage mirrors qrc.AuthMessage: the text whose Lamport digest a leaf signs.
func authMessage(chainID, registry, consumer, addr string, leaf int, payload string) string {
	return "coalqrc:authorize:v1:" + chainID + ":" + registry + ":" + consumer + ":" + addr + ":" + strconv.Itoa(leaf) + ":" + payload
}

func attemptMessage(chainID, addr, to string, amount, nonce int64) string {
	return "coalmine:withdraw:" + chainID + ":" + addr + ":" + to + ":" + strconv.FormatInt(amount, 10) + ":" + strconv.FormatInt(nonce, 10)
}
