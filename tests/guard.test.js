'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {publicIP,parseTarget}=require('../src/guard');
test('rejects unsafe addresses',()=>{for(const s of ['127.0.0.1','10.0.0.10','172.17.0.1','192.168.4.25','169.254.169.254','::1','fd00::1','fe80::1','0.0.0.0'])assert.equal(publicIP(s),false,s)});
test('accepts public addresses',()=>{for(const s of ['1.1.1.1','8.8.8.8','2606:4700:4700::1111'])assert.equal(publicIP(s),true,s)});
test('accepts HTTPS DNS names',()=>assert.equal(parseTarget('https://www.radiohead.com/').hostname,'www.radiohead.com'));
test('rejects private and non-HTTPS targets',()=>{for(const s of ['http://example.com','https://localhost','https://127.0.0.1','https://[::1]/','https://example.com:8443','https://test.local','https://a.invalid'])assert.throws(()=>parseTarget(s),s)});
