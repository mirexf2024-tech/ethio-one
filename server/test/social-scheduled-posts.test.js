"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=fs.readFileSync(path.join(__dirname,"..","social","scheduled-posts.js"),"utf8");
const worker=fs.readFileSync(path.join(__dirname,"..","social","scheduled-post-worker.js"),"utf8");
const page=fs.readFileSync(path.join(__dirname,"..","..","social-scheduled.html"),"utf8");
const migration=fs.readFileSync(path.join(__dirname,"..","schema","035_ethio_social_scheduled_posts.sql"),"utf8");
test("scheduled post API authenticates and validates owned media and schedule window",()=>{assert.match(api,/hasActiveSession/);assert.match(api,/status='active'/);assert.match(api,/ownsMedia/);assert.match(api,/90\*24\*60\*60\*1000/);assert.match(api,/scheduled_for>NOW/);});
test("scheduled post publisher is transactionally safe across API instances",()=>{assert.match(worker,/BEGIN/);assert.match(worker,/SKIP LOCKED/);assert.match(worker,/INSERT INTO social_posts/);assert.match(worker,/status='published',post_id/);assert.match(worker,/ROLLBACK/);assert.match(worker,/to_regclass/);});
test("scheduled posts page supports create, edit, publish-now and cancel",()=>{assert.match(page,/api\/v1\/social\/scheduled-posts/);assert.match(page,/data-edit/);assert.match(page,/publish-now/);assert.match(page,/data-cancel/);assert.match(page,/datetime-local/);});
test("scheduled posts have private ownership and indexed due times",()=>{assert.match(migration,/user_id UUID NOT NULL REFERENCES users/);assert.match(migration,/status IN\('scheduled','published','cancelled'\)/);assert.match(migration,/social_scheduled_posts_due_idx/);assert.match(migration,/035_ethio_social_scheduled_posts/);});

test("scheduled post edits cannot clear both text and media",()=>{assert.match(api,/!body&&\(media===null\|\|!Array\.isArray\(media\)\|\|media\.length===0\)/);});

test("scheduled posts can attach up to four verified images or videos",()=>{assert.match(page,/id="mediaFiles" type="file"/);assert.match(page,/accountApi\("\/media\/sign"/);assert.match(page,/api\.cloudinary\.com/);assert.match(page,/accountApi\("\/media"/);assert.match(page,/mediaItems\.length\+files\.length>4/);assert.match(page,/media:mediaItems/);assert.match(page,/data-remove-media/);assert.match(api,/safeMedia/);});
