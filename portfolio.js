const byId = (id) => document.getElementById(id);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderLinks(container, links) {
  for (const { label, url } of links) {
    const link = element("a", "external-link", label);
    link.href = url;
    container.append(link);
  }
  container.hidden = links.length === 0;
}

function image(src, alt) {
  const img = element("img");
  img.src = src;
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function renderProfile(profile) {
  byId("profile-title").textContent = profile.name;
  byId("profile-role").textContent = profile.role;
  byId("about-name-en").textContent = profile.name;
  byId("about-name").textContent = profile.nameJa;
  renderLinks(byId("profile-links"), profile.links);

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
    picture.append(image(project.image, project.alt));

    const copy = element("div", "project-copy");
    const title = element("h3", "project-title");
    title.append(
      element("span", "project-name", project.name),
      element("span", "project-subtitle", project.subtitle)
    );
    const links = element("div", "project-links");
    renderLinks(links, project.links);
    copy.append(title, element("p", "project-description", project.description), links);

    layout.append(copy, picture);
    article.append(layout);
    byId("project-list").append(article);
  }
}

function renderContact({ message, email }) {
  byId("contact-message").textContent = message;
  const contact = email
    ? element("a", "email-pill", email)
    : element("span", "email-pill", "メール連絡先は準備中");
  if (email) contact.href = "mailto:" + email;
  byId("contact-email").append(contact);
}

try {
  const response = await fetch("./content.json");
  if (!response.ok) throw new Error("Content request failed: " + response.status);
  const { profile, projects, contact } = await response.json();
  renderProfile(profile);
  renderProjects(projects);
  renderContact(contact);
} catch (error) {
  const message = byId("load-error");
  message.textContent = "掲載情報を読み込めませんでした。プレビュー用の URL から開き直してください。";
  message.hidden = false;
  console.error(error);
}
