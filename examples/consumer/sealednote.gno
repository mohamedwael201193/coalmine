// Package sealednote is the smallest realm that honours a coalseal seal: an
// address's note can change only with that address's one-time quantum-safe
// signature. The account's ordinary private key is useless here.
package sealednote

import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal"

var notes = map[address]string{}

// SetPayload is the text the owner signs (after the fixed prefix coalseal adds).
func SetPayload(text string) string { return "setnote:" + text }

// Set stores text as addr's note. leaf is the one-time key (0..62) and proof its
// 33,152-byte signature of SetPayload(text). Anyone may relay; the signature
// is the authority. Authorize panics unless addr has a FINAL seal and the proof
// is valid and unused, so there is no result to forget to check.
func Set(cur realm, addr address, leaf int64, text string, proof []byte) {
	coalseal.Authorize(cross(cur), addr, leaf, SetPayload(text), proof)
	notes[addr] = text
}

// Note returns addr's note.
func Note(addr address) string { return notes[addr] }
