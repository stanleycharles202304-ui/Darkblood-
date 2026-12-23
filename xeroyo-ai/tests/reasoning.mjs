import assert from "node:assert/strict";
import {calculate} from "../app/calculator.js";
import {planSearch,parseSearch} from "../app/research.js";
const examples=[
 ["What is 0.1 + 0.2?","0.3"],["(2+3) × 8","40"],["20% of 150","30"],["12.5% of 800","100"],
 ["Calculate 10 - 2 * 3","4"],["14 / 21","2/3"],["-12 / 4","−3"],["3 / 0","Division by zero is undefined."],
 ["1/(8-8)","Division by zero is undefined."],["8/0/2+1","Division by zero is undefined."],["(8/0)*3*2","Division by zero is undefined."],["12x8","96"],[".25 + .375","0.625"],["2+(3*4)","14"],
 ["cuánto es 20 por 15","300"],["3.5 times 2","7"],["1/3 + 1/3 + 1/3","1"],["5--3","8"],
 ["2+2 and why?",null],["...",null],["2 3+5",null],["(3+2",null],["2026-12-21",null],["42",null],["100 + 15%",null],["Math.random()",null]];
for(const [q,a] of examples)assert.equal(calculate(q),a,q);
for(const v of ["my password is 12345678","search for name@example.org","translate this message","Fix my program","I have an appointment today"])assert.equal(planSearch(v),null);
for(const [text,link] of [["Summarize https://www.nasa.gov, please","https://www.nasa.gov"],["Read https://www.nasa.gov!","https://www.nasa.gov"],["Look (https://www.nasa.gov/a)","https://www.nasa.gov/a"],
 ["https://en.wikipedia.org/wiki/Mercury_(planet)","https://en.wikipedia.org/wiki/Mercury_(planet)"],["https://www.example.com/news/world-election-results-live-updates-today","https://www.example.com/news/world-election-results-live-updates-today"]])
 assert.deepEqual(planSearch(text),{query:link,links:true},text);
for(const link of ["https://example.org/?token=abc","https://example.org/share/some-page","https://example.org/a/abcdefghij0123456789abcdefghij0123","https://example.org/a/550e8400-e29b-41d4-a716-446655440000","https://127.0.0.1/"])
 assert.deepEqual(planSearch(link),{blocked:true},link);
const data=JSON.stringify({results:[{title:"Old",url:"https://some.example.org/2015",published_at:"2015-01-01"},{title:"New",url:"https://other.example.org/",published_at:"2026-11-15"}]});
assert.equal(parseSearch(data,"Latest news")[0].title,"New");
assert.equal(parseSearch(data,"Books")[0].title,"Old");
console.log("Passed",examples.length,"arithmetic cases, privacy routing and ranking");
