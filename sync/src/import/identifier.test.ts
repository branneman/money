import assert from "node:assert/strict";
import { test } from "node:test";

import { hashIdentifier, identifierReader } from "./identifier.ts";

test("a hashed identifier has a known answer, so its input can never drift unnoticed", () => {
  assert.equal(
    hashIdentifier(["2025-01-02", "Example Shop", "-12,34"]),
    "5f39e4fee42d8ad91144f40d4c477ed6",
  );
});

test("the order of the cells is part of the identifier", () => {
  assert.equal(
    hashIdentifier(["Example Shop", "2025-01-02", "-12,34"]),
    "cffa28c4b71c15eb096f503c023ab547",
  );
});

test("cells that join to the same text still give different identifiers", () => {
  assert.notEqual(hashIdentifier(["a,b", "c"]), hashIdentifier(["a", "b,c"]));
  assert.notEqual(hashIdentifier(['a"', "b"]), hashIdentifier(["a", '"b']));
  assert.notEqual(hashIdentifier(["a\nb"]), hashIdentifier(["a", "b"]));
  assert.notEqual(hashIdentifier(["ab"]), hashIdentifier(["a", "b"]));
});

test("cells are hashed as they are, untrimmed", () => {
  assert.notEqual(hashIdentifier(["x "]), hashIdentifier(["x"]));
});

test("a letter beyond ASCII hashes the same whichever encoding the file was read from", () => {
  const decoded = String.fromCodePoint(0x63, 0x61, 0x66, 0xe9);
  assert.equal(hashIdentifier(["café"]), hashIdentifier([decoded]));
  assert.match(hashIdentifier(["café"]), /^[0-9a-f]{32}$/);
});

test("an identifier column is read as its cell, untouched", () => {
  const read = identifierReader({ column: "Sequence" }, ["Booked", "Sequence"]);
  assert.equal(read(["2025-01-02", " 0001 "]), " 0001 ");
});

test("a hashed identifier reads the listed columns in the listed order", () => {
  const read = identifierReader({ hash: ["Amount", "Booked"] }, ["Booked", "Note", "Amount"]);
  assert.equal(
    read(["2025-01-02", "anything", "-12,34"]),
    hashIdentifier(["-12,34", "2025-01-02"]),
  );
  assert.equal(read(["2025-01-02", "else", "-12,34"]), read(["2025-01-02", "anything", "-12,34"]));
});
