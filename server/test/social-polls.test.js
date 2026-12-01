"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=fs.readFileSync(path.join(__dirname,"..","social","polls.js"),"utf8");
const page=fs.readFileSync(path.join(__dirname,"..","..","social-polls.html"),"utf8");
const migration=fs.readFileSync(path.join(__dirname,"..","schema","032_ethio_social_polls_quizzes.sql"),"utf8");
const social=fs.readFileSync(path.join(__dirname,"..","..","social.html"),"utf8");
test("poll API validates poll and quiz choices and voting",()=>{
 assert.match(api,/options\.length<2\|\|options\.length>8/);
 assert.match(api,/correctOption/);
 assert.match(api,/poll\.allow_multiple/);
 assert.match(api,/FOR UPDATE/);
 assert.match(api,/ON CONFLICT DO NOTHING/);
});
test("quiz correct answers are revealed only after a vote or closure",()=>{
 assert.match(api,/p\.kind==="quiz"&&\(userOptionIds\.length>0\|\|p\.effective_status==="closed"\)/);
 assert.match(api,/is_correct:reveal\?Boolean\(o\.is_correct\):null/);
});
test("polls and quizzes use their own additive database schema",()=>{
 assert.match(migration,/CREATE TABLE IF NOT EXISTS social_polls/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS social_poll_options/);
 assert.match(migration,/CREATE TABLE IF NOT EXISTS social_poll_votes/);
 assert.match(migration,/032_ethio_social_polls_quizzes/);
});
test("Social polls page links to the dedicated API and is not a coming-soon teaser",()=>{
 assert.match(page,/api\/v1\/social\/polls/);
 assert.match(page,/id="createBtn"/);
 assert.match(page,/data-vote/);
 assert.doesNotMatch(page,/Coming soon/i);
});

test("Social navigation opens the working polls page instead of a coming-soon button",()=>{
 assert.match(social,/<a class="upcoming-link" href="\\/social-polls\\.html">/);
 assert.doesNotMatch(social,/data-coming-soon=["']polls["']/);
});
test("poll API filters blocked and private-profile authors",()=>{
 assert.match(api,/profile_visibility/);
 assert.match(api,/social_blocks/);
 assert.match(api,/social_follows/);
});
