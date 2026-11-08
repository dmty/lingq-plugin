// node caret.test.js
const assert = require("assert");
const { caretIndexInMarkdown: f } = require("./content.js");

const ja = "私は猫が好きです。猫は可愛い。";
assert.strictEqual(f(ja, "", "私"), 0);
assert.strictEqual(f(ja, "私は", "猫"), 2);
assert.strictEqual(f(ja, "私は猫が好きです", "猫"), ja.lastIndexOf("猫"));

const md = "Hello **world** and world";
assert.strictEqual(f(md, "Hello ", "world"), 8);
assert.strictEqual(f(md, "Hello world and ", "world"), md.lastIndexOf("world"));

assert.strictEqual(f("a  b c", "a b ", "c"), 5);
assert.strictEqual(f("abc", "", "zzz"), 0);
assert.strictEqual(f("abc", "", ""), 0);

console.log("ok");
