import { deriveProgression, repeatCount } from "../progression";
import { deepEq, done, eq, test } from "./harness";

test("smallest repeating cycle", () => {
  deepEq(deriveProgression(["Am", "F", "C", "G", "Am", "F"]), ["Am", "F", "C", "G"]);
  deepEq(deriveProgression(["Am", "Am", "F", "F", "Am", "F"]), ["Am", "F"]);
  deepEq(deriveProgression(["C", "G", "C"]), ["C", "G"]);
  deepEq(deriveProgression(["C", "D", "G"]), ["C", "D", "G"]);
  deepEq(deriveProgression(["", " C ", "C"]), ["C"]);
  deepEq(deriveProgression([]), []);
});

test("repeatCount", () => {
  eq(repeatCount(["Am", "F", "Am", "F"]), 2);
  eq(repeatCount(["Am", "F", "C", "G", "Am", "F"]), 1);
  eq(repeatCount([]), 0);
});

done("progression");
