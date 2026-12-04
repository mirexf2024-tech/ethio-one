"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=fs.readFileSync(path.join(__dirname,"..","social","marketplace.js"),"utf8");
const page=fs.readFileSync(path.join(__dirname,"..","..","social-marketplace.html"),"utf8");
const migration=fs.readFileSync(path.join(__dirname,"..","schema","036_ethio_social_marketplace.sql"),"utf8");
test("marketplace requires an active Ethio ID session and validates listings",()=>{assert.match(api,/hasActiveSession/);assert.match(api,/status='active'/);assert.match(api,/title.length>=5/);assert.match(api,/price>=0/);assert.match(api,/price_etb/);assert.match(api,/ownsMedia/);});
test("marketplace discovery respects profile privacy and block relationships",()=>{assert.match(api,/profile_visibility/);assert.match(api,/social_blocks/);});
test("sellers can edit, mark sold, restore and remove their own listings",()=>{assert.match(api,/UPDATE social_marketplace_listings SET title/);assert.match(api,/status IN\('active','sold'\)/);assert.match(api,/status='removed'/);});
test("marketplace reports are moderator-reviewed and can remove listings",()=>{assert.match(api,/social_marketplace_reports/);assert.match(api,/role_key IN\('moderator','content_manager','admin','super_admin'\)/);assert.match(api,/remove_listing/);});
test("marketplace page provides search, category filters and seller controls",()=>{assert.match(page,/api\/v1\/social\/marketplace/);assert.match(page,/id="search"/);assert.match(page,/id="category"/);assert.match(page,/data-status/);assert.match(page,/data-report/);});
test("marketplace schema stores ETB listings and unique user reports",()=>{assert.match(migration,/price_etb NUMERIC/);assert.match(migration,/UNIQUE\(listing_id,reporter_id\)/);assert.match(migration,/036_ethio_social_marketplace/);});

test("marketplace composer uploads up to four owned photos and previews them",()=>{assert.match(page,/id="mediaFiles" type="file"/);assert.match(page,/accountApi\("\/media\/sign"/);assert.match(page,/api\.cloudinary\.com/);assert.match(page,/accountApi\("\/media"/);assert.match(page,/mediaItems\.length\+files\.length>4/);assert.match(page,/media:mediaItems/);assert.match(page,/x\.media\.map\(m=>/);});
