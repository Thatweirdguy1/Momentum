import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('./nutrition-data.js', import.meta.url), 'utf8');
const {waterAmountMl} = await import('data:text/javascript,' + encodeURIComponent(source));

assert.equal(waterAmountMl(250, 'ml'), 250);
assert.equal(waterAmountMl(8, 'oz'), 237);
assert.equal(waterAmountMl(1, 'cup'), 237);
assert.equal(waterAmountMl(338.1, 'oz'), 9999);
assert.equal(waterAmountMl(10001, 'ml'), undefined);
assert.equal(waterAmountMl(NaN, 'oz'), undefined);
assert.equal(waterAmountMl(-1, 'ml'), undefined);
