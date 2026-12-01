const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(root, "social.html"), "utf8");
const routes = fs.readFileSync(path.join(root, "server", "social", "routes.js"), "utf8");

test("Ethio Social browser scripts parse without syntax errors", () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1].trim())
    .filter(Boolean);
  assert.ok(scripts.length > 0, "social.html should contain its application script");
  for (const [index, source] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(source, { filename: `social-inline-${index}.js` }));
  }
});

test("Ethio Social keeps its core user workflows in the page", () => {
  for (const id of [
    "feed", "storiesBar", "postModal", "storyCreateModal", "profileEditModal",
    "notificationsModal", "messagesModal", "callModal", "incomingCallModal",
    "groupManageModal", "notificationPrefsModal", "postActionsModal",
    "savedPostsModal", "memberProfileModal", "actionDownload"
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`), `missing UI workflow: ${id}`);
  }
});

test("Ethio Social frontend retains its implemented API workflows", () => {
  for (const endpoint of [
    "/feed", "/stories", "/conversations", "/groups", "/calls/ice-servers",
    "/creator/analytics", "/video-view-preference", "/bookmarks", "/reports"
  ]) {
    assert.ok(html.includes(endpoint), `missing frontend API reference: ${endpoint}`);
  }
});

test("Group chats keep group refreshes separate from private conversations", () => {
  assert.match(html, /activeConversationKind==="group"\?loadGroupMessages\(window\.activeConversation\):loadMessages\(window\.activeConversation\)/);
  assert.match(html, /if\(activeConversationKind!=="group"\|\|window\.activeConversation!==id\)return/);
  assert.match(html, /if\(activeConversationKind!=="private"\|\|window\.activeConversation!==id\)return/);
});

test("Group information includes members and an add-member flow", () => {
  for (const id of ["groupInfoHero", "groupInfoSummary", "groupAddMemberBtn", "groupMemberSearch", "groupMemberList"]) {
    assert.match(html, new RegExp(`id=["']${id}["']`), `missing group information element: ${id}`);
  }
  assert.match(html, /activeGroupMembers\.some/);
});

test("Ethio Social API keeps authentication, media validation and Social-owned routes", () => {
  for (const route of [
    'router.get("/feed"', 'router.post("/posts"',
    'router.post("/stories"', 'router.post("/groups"',
    'router.post("/posts/:id/view"', 'router.get("/stories/:id/views"',
    'router.get("/stories/archive"', 'router.get("/creator/analytics"'
  ]) {
    assert.ok(routes.includes(route), `missing API route: ${route}`);
  }
  assert.match(routes, /router\.use\(\["\/conversations", "\/calls", "\/groups\/:id\/messages"\]/);
  assert.doesNotMatch(routes, /router\.(?:get|post|patch|delete)\(["']\/(?:conversations|calls)/);
  assert.doesNotMatch(routes, /router\.(?:get|post|patch|delete)\(["']\/groups\/:id\/messages/);
  assert.match(routes, /function requireAuth/);
  assert.match(routes, /const safeMedia\s*=/);
  assert.match(routes, /SOCIAL_TURN_URLS/);
});

test("Creator analytics are only opened from the signed-in owner's profile", () => {
  assert.ok(html.includes('profile-analytics-btn') && html.includes('id="creatorInsightsBtn"'));
  assert.ok(!html.includes('margin:-4px 0 12px"><button class="gold" id="creatorInsightsBtn"'));
  assert.ok(routes.includes('router.get("/creator/analytics",requireAuth'));
  assert.ok(routes.includes('FROM social_posts WHERE user_id=$1'));
  assert.ok(routes.includes('set("Cache-Control","no-store")'));
});

test("Group title opens Telegram-style group information", () => {
  assert.ok(html.includes('$("#chatPersonInfo")?.addEventListener("click"'));
  assert.ok(html.includes('openGroupSettings(window.activeConversation)'));
  assert.ok(html.includes('id="groupInfoHero"') && html.includes('id="groupMemberList"'));
});

test("Social recognizes bearer sessions even when a CSRF cookie token exists", () => {
  assert.match(html, /const token=\(\)=>cookieAuthenticated\?null:sessionStorage\.getItem\("ethioOneAccessToken"\)/);
  assert.match(html, /const hasSession=\(\)=>cookieAuthenticated\|\|!!token\(\)\|\|!!sessionStorage\.getItem\("ethioOneRefreshToken"\)/);
  assert.ok(html.includes('csrfToken=d.csrfToken||""}}catch{}})();'));
  assert.match(html, /if\(!authenticated&&token\(\)\)/);
});

test("All main app pages include the shared ETHIO ONE logo loader", () => {
  for (const file of ["index.html", "auth.html", "social.html", "chat.html", "tube.html"]) {
    const page = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(page, /<script src="\/loading\.js" defer><\/script>/, file + " should load the shared logo animation");
  }
  const loader = fs.readFileSync(path.join(root, "loading.js"), "utf8");
  assert.match(loader, /ethio-one-app\.svg/);
  assert.match(loader, /prefers-reduced-motion/);
});

test("Dedicated story viewer includes pause and owner-only viewer list controls", () => {
  const storyPage = fs.readFileSync(path.join(root, "social-story.html"), "utf8");
  const scripts = [...storyPage.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((match) => match[1].trim()).filter(Boolean);
  assert.ok(scripts.length > 0);
  for (const [index, source] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(source, { filename: `story-inline-${index}.js` }));
  assert.match(storyPage, /function togglePause/);
  assert.match(storyPage, /function loadViewers/);
  assert.match(storyPage, /s\.user_id===currentUserId/);
  assert.match(storyPage, /\/stories\//);
});

test("Story archive is a private dedicated page and uses the authenticated archive API", () => {
  const archive = fs.readFileSync(path.join(root, "social-story-archive.html"), "utf8");
  assert.ok(archive.includes("/stories/archive"));
  assert.ok(archive.includes('"/stories/"+encodeURIComponent(b.dataset.delete)'));
  assert.ok(archive.includes("Only you can access this archive"));
  assert.ok(html.includes("/social-story-archive.html"));
  assert.match(routes, /WHERE s.user_id=\$1 AND s.expires_at<=NOW\(\)/);
});

test("Story Highlights API is owner-scoped and exposes public profile collections", () => {
  for (const route of [
    'router.get("/stories/mine"',
    'router.get("/story-highlights"',
    'router.get("/users/:id/story-highlights"',
    'router.get("/story-highlights/:id"',
    'router.post("/story-highlights"',
    'router.patch("/story-highlights/:id"',
    'router.delete("/story-highlights/:id"'
  ]) assert.ok(routes.includes(route), "missing Story Highlights route: " + route);
  assert.match(routes, /WHERE s\.user_id=\$1 ORDER BY s\.created_at DESC LIMIT 200/);
  assert.match(routes, /Highlights can contain only your own stories/);
  const manager = fs.readFileSync(path.join(root, "social-story-highlights.html"), "utf8");
  const viewer = fs.readFileSync(path.join(root, "social-story-highlight.html"), "utf8");
  const profile = fs.readFileSync(path.join(root, "social-profile.html"), "utf8");
  for (const page of [manager, viewer, profile]) {
    const scripts = [...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim()).filter(Boolean);
    for (const [i, source] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(source, {filename: "highlights-" + i + ".js"}));
  }
  assert.ok(manager.includes("/stories/mine"));
  assert.ok(manager.includes("/story-highlights"));
  assert.ok(viewer.includes("/story-highlights/"));
  assert.ok(profile.includes("highlightsRoot"));
});

test("Post drafts are private, validated and available through a dedicated page", () => {
  for (const route of ['router.get("/post-drafts"', 'router.post("/post-drafts"', 'router.patch("/post-drafts/:id"', 'router.delete("/post-drafts/:id"']) {
    assert.ok(routes.includes(route), "missing post draft route: " + route);
  }
  assert.match(routes, /FROM social_post_drafts WHERE user_id=\$1/);
  assert.match(routes, /WHERE id=\$1 AND user_id=\$2/);
  assert.match(routes, /!Array\.isArray\(media\)/);
  const page = fs.readFileSync(path.join(root, "social-drafts.html"), "utf8");
  assert.ok(page.includes("/post-drafts"));
  assert.ok(html.includes('id="saveDraftBtn"'));
  assert.ok(html.includes('editingDraftId'));
  const scripts = [...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim()).filter(Boolean);
  for (const [i, source] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(source, {filename: "drafts-" + i + ".js"}));
  const migration = fs.readFileSync(path.join(root, "server", "schema", "014_ethio_social_post_drafts.sql"), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS social_post_drafts/);
});

test("Desktop Social has three-column navigation/feed/creator workspace while mobile stays single-column", () => {
  assert.match(html, /class="right social-right-rail"/);
  assert.match(html, /grid-template-columns:220px minmax\(0,680px\) 220px/);
  assert.match(html, /@media\(max-width:700px\)[\s\S]*?social-right-rail\{display:none!important\}/);
  for (const href of ["/social-analytics.html", "/social-story-highlights.html", "/social-story-archive.html", "/social-drafts.html", "/social-saved.html"]) {
    assert.ok(html.includes(href), "missing creator shortcut " + href);
  }
});

test("Story reactions and replies are validated, permission-checked and visible in the viewer", () => {
  for (const route of [
    'router.get("/stories/:id/interactions"',
    'router.post("/stories/:id/reaction"',
    'router.delete("/stories/:id/reaction"',
    'router.get("/stories/:id/replies"',
    'router.post("/stories/:id/replies"',
    'router.delete("/stories/:storyId/replies/:replyId"'
  ]) assert.ok(routes.includes(route), "missing story interaction route: " + route);
  assert.match(routes, /social_story_reactions/);
  assert.match(routes, /social_story_replies/);
  const page = fs.readFileSync(path.join(root, "social-story.html"), "utf8");
  assert.ok(page.includes('data-reaction="love"'));
  assert.ok(page.includes('id="replyForm"'));
  assert.ok(page.includes("/interactions"));
  assert.ok(page.includes("/replies"));
  const scripts = [...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim()).filter(Boolean);
  for (const [i, source] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(source, {filename: "story-interactions-" + i + ".js"}));
  const migration = fs.readFileSync(path.join(root, "server", "schema", "015_ethio_social_story_interactions.sql"), "utf8");
  assert.match(migration, /social_story_reactions/);
  assert.match(migration, /social_story_replies/);
});



test("Short-video discovery uses the existing public video feed and mobile scroll snapping", () => {
  const clips = fs.readFileSync(path.join(root, "social-clips.html"), "utf8");
  const scripts = [...clips.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1].trim()).filter(Boolean);
  assert.ok(scripts.length > 0, "clips page should contain its feed loader");
  for (const [index, source] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(source, { filename: "social-clips-inline-" + index + ".js" }));
  }
  assert.match(clips, /const q="\?type=video&limit=20"/);
  assert.match(clips, /fetch\(API\+"\/feed"\+q/);
  assert.match(clips, /scroll-snap-type:y mandatory/);
  assert.match(clips, /IntersectionObserver/);
  assert.match(clips, /preload=/);
  assert.match(clips, /dataSaverEnabled/);
  assert.match(clips, /autoplayEnabled/);
  assert.ok(html.includes('href="/social-clips.html"'), "Social navigation should expose Clips");
  assert.ok(!clips.includes("/conversations") && !clips.includes("/calls"), "Clips must not own chat or calls");
});

test("Ethio Social exposes one centralized settings hub with the agreed sections", () => {
  for (const section of ["account", "privacy", "security", "notifications", "language", "appearance", "data", "help"]) {
    assert.match(html, new RegExp('data-settings-tab="' + section + '"'), "missing settings section: " + section);
  }
  assert.match(html, /api\/v1\/auth/);
  assert.match(html, /\/sessions\/revoke-others/);
  assert.match(html, /\/notification-preferences/);
  assert.match(html, /ethioSocialDataSaver/);
  assert.match(html, /ethioSocialAutoplay/);
});

test("ETHIO ONE dashboard uses distinct logos for all six core services", () => {
  const dashboard = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const logo of ["ethio-social", "ethio-chat", "ethio-live", "ethio-tube", "payo", "debo"]) {
    assert.ok(dashboard.includes("/icons/" + logo + ".svg"), "missing service logo " + logo);
  }
  assert.match(dashboard, /"PAYO":"everyday","DEBO":"connect"/);
  assert.match(dashboard, /class="service-logo"/);
});
