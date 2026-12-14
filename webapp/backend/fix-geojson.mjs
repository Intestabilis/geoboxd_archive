import fs from "fs";

// Вкажи шлях до твого оригінального файлу з GitHub
const rawData = fs.readFileSync("ukraine-regions.geojson", "utf8");
const geojson = JSON.parse(rawData);

geojson.features.forEach((feature) => {
  // Якщо це звичайний полігон, але має більше одного масиву (острови)
  if (
    feature.geometry.type === "Polygon" &&
    feature.geometry.coordinates.length > 1
  ) {
    // Змінюємо тип на MultiPolygon
    feature.geometry.type = "MultiPolygon";

    // Беремо кожну "дірку" і робимо її окремим незалежним полігоном-островом
    feature.geometry.coordinates = feature.geometry.coordinates.map((ring) => [
      ring,
    ]);
  }
});

fs.writeFileSync("./ukraine-regions-fixed.geojson", JSON.stringify(geojson));
console.log("Готово! Структурну помилку виправлено.");
