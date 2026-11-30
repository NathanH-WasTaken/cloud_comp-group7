const MAX_IMAGE_SIZE = 500 * 1024;

const grid = document.querySelector("#gallery-grid");
const message = document.querySelector("#gallery-message");
const form = document.querySelector("#add-form");

async function fetchAnime() {
  const response = await fetch("/api/anime");
  if (!response.ok) {
    throw new Error(`Anime API returned ${response.status}`);
  }
  return response.json();
}

function createCard(anime) {
  const card = document.createElement("details");
  card.className = "anime-card";
  card.setAttribute("name", "gallery");

  const media = document.createElement("div");
  media.className = "anime-card-media";
  if (anime.image) {
    const image = document.createElement("img");
    image.src = anime.image;
    image.alt = anime.title;
    media.appendChild(image);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "anime-placeholder";
    placeholder.textContent = anime.title.charAt(0);
    media.appendChild(placeholder);
  }

  const heading = document.createElement("div");
  heading.className = "anime-card-content";
  const title = document.createElement("h2");
  title.textContent = anime.title;
  heading.appendChild(title);

  const summary = document.createElement("summary");
  summary.append(media, heading);

  const body = document.createElement("div");
  body.className = "anime-card-content";
  const description = document.createElement("p");
  description.className = "anime-description";
  description.textContent = anime.description;
  body.appendChild(description);

  card.append(summary, body);
  return card;
}

async function loadGallery() {
  try {
    const records = await fetchAnime();
    grid.replaceChildren(...records.map(createCard));
    message.textContent =
      records.length === 0 ? "No anime yet. Click + Add anime!" : "";
  } catch (error) {
    message.textContent = "Unable to load the gallery. Please try again later.";
    console.error("Unable to load gallery", error);
  }
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function addAnime(event) {
  event.preventDefault();
  const file = document.querySelector("#image").files[0];
  if (file.size > MAX_IMAGE_BYTES) {
    message.textContent = "Image is too big. The max size is 500 KB.";
    return;
  }
  message.textContent = "Saving...";
  try {
    const response = await fetch("/api/anime", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: document.querySelector("#title").value,
        genre: document.querySelector("#genre").value,
        description: document.querySelector("#description").value,
        imageType: file.type,
        imageData: await readImage(file),
      }),
    });
    if (response.status === 409) {
      message.textContent = "That anime is already in the gallery.";
      return;
    }
    if (!response.ok) {
      message.textContent = "Could not save the anime. Please try again.";
      return;
    }
    form.reset();
    form.hidden = true;
    loadGallery();
  } catch (error) {
    message.textContent = "Could not save the anime. Please try again.";
    console.error("Unable to add anime", error);
  }
}

document.querySelector("#add-btn").addEventListener("click", () => {
  form.hidden = !form.hidden;
});
form.addEventListener("submit", addAnime);
loadGallery();
