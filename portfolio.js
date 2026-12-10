// DOM and link helpers
const byId = (id) => document.getElementById(id);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function safeUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw.trim());
    return ["https:", "http:"].includes(url.protocol) && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

function gmailComposeUrl(email) {
  return email ? "https://mail.google.com/mail/u/0/?tf=cm&to=" + encodeURIComponent(email) : null;
}

function renderLinks(container, links, email) {
  for (const { label, url, contact, icon } of links) {
    const destination = contact === "email" ? gmailComposeUrl(email) : safeUrl(url);
    if (!destination) continue;
    const link = element("a", "external-link", label);
    if (icon && container.id === "profile-links") {
      link.classList.add("service-icon");
      link.title = label;
      link.replaceChildren(image(icon, label));
    }
    link.href = destination;
    container.append(link);
  }
  container.hidden = container.childElementCount === 0;
}

function image(src, alt) {
  const img = element("img");
  img.src = src;
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

// Profile, projects, and contact
function renderProfile(profile, email) {
  byId("profile-title").textContent = profile.name;
  byId("profile-role").textContent = profile.role;
  byId("about-name-en").textContent = profile.aboutNameEn ?? profile.name;
  byId("about-name").textContent = profile.nameJa;
  renderLinks(byId("profile-links"), profile.links, email);

  for (const { label, value } of profile.details) {
    const row = element("div");
    row.append(element("dt", "", label), element("dd", "", value));
    byId("about-details").append(row);
  }
  for (const paragraph of profile.bio) {
    byId("about-bio").append(element("p", "", paragraph));
  }
  for (const photo of profile.photos) {
    const frame = element("figure", "collage-" + photo.position);
    frame.append(image(photo.src, photo.alt));
    if (photo.caption) {
      const caption = element("figcaption", "", photo.caption);
      caption.lang = "en";
      frame.append(caption);
    }
    byId("about-photos").append(frame);
  }
}

function renderProjects(projects) {
  for (const project of projects) {
    const article = element("article", "project");
    const layout = element("div", "project-layout content-width");
    const picture = element("div", "project-picture");
    if (project.imageLayout === "portrait") picture.classList.add("portrait");
    picture.append(image(project.image, project.alt));

    const copy = element("div", "project-copy");
    const title = element("h3", "project-title");
    const label = element("p", "project-label");
    label.append(
      element("span", "project-number", project.number),
      element("span", "project-category", project.category)
    );
    title.append(element("span", "project-name", project.name));
    if (project.subtitle) title.append(element("span", "project-subtitle", "―" + project.subtitle));

    const tags = element("ul", "project-tags");
    for (const tag of project.tags ?? []) tags.append(element("li", "", tag));
    const links = element("div", "project-links");
    renderLinks(links, project.links);
    copy.append(label, title, element("p", "project-description", project.description), tags, links);

    layout.append(copy, picture);
    article.append(layout);
    byId("project-list").append(article);
  }
}

function renderContact({ message, email }) {
  byId("contact-message").textContent = message;
  const destination = gmailComposeUrl(email);
  const contact = destination
    ? element("a", "email-pill", email)
    : element("span", "email-pill", "メール連絡先は準備中");
  if (destination) contact.href = destination;
  byId("contact-email").append(contact);
}

// Content validation
function validate(data) {
  const s = value => typeof value === "string";
  const list = (v, check) => Array.isArray(v) && v.every(check);
  const link = v => v && s(v.label) && s(v.url);
  const profileLink = v => link(v) || (v && s(v.label) && v.contact === "email");
  const asset = v => s(v) && /^img\/[\w./-]+$/.test(v) && !v.split("/").includes("..");
  const p = data?.profile;
  const c = data?.contact;

  return p && c && s(p.name) && s(p.nameJa) && s(p.role)
    && (p.aboutNameEn == null || s(p.aboutNameEn))
    && list(p.links, item => profileLink(item) && (item.icon == null || asset(item.icon)))
    && list(p.details, x => x && s(x.label) && s(x.value))
    && list(p.bio, s)
    && list(p.photos, x => x && s(x.position) && /^[a-z-]+$/.test(x.position) && asset(x.src)
         && s(x.alt) && (x.caption == null || s(x.caption)))
    && list(data.projects, x => x && s(x.name) && s(x.subtitle) && s(x.number) && s(x.category)
         && s(x.description) && asset(x.image) && s(x.alt) && list(x.tags, s) && list(x.links, link))
    && s(c.message) && (c.email == null || c.email === "" || (s(c.email) && /^[^\s<>@]+@[^\s<>@]+$/.test(c.email)));
}

// Load JSON over the saved HTML
try {
  const response = await fetch("./content.json");
  if (!response.ok) throw new Error("Content request failed: " + response.status);
  const data = await response.json();
  if (!validate(data)) throw new Error("Invalid portfolio content format");
  for (const id of [
    "profile-links",
    "about-details",
    "about-bio",
    "about-photos",
    "project-list",
    "contact-email"
  ]) {
    byId(id).replaceChildren();
  }
  renderProfile(data.profile, data.contact.email);
  renderProjects(data.projects);
  renderContact(data.contact);
} catch (error) {
  // Keep the checked-in HTML snapshot readable if JSON is unavailable.
  // No dummy menu, empty page, or request to reload.
  if (location.protocol !== "file:") console.warn("Using the saved portfolio content.", error);
}
