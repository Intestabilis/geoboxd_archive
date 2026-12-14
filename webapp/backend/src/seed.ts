import * as fs from "fs";
import * as path from "path";
import csv from "csv-parser";
import { AppDataSource } from "./data-source.js";
import { PointOfInterest } from "./entities/PointOfInterest.js";

async function runSeeder() {
  await AppDataSource.initialize();
  const poiRepo = AppDataSource.getRepository(PointOfInterest);
  console.log("DB connected. Підготовка бази до оновлення...");

  // 1. Очищуємо старі POI та взаємодії, а також скидаємо старі nlp_profile користувачів
  await AppDataSource.query(
    `TRUNCATE TABLE interactions, points_of_interest RESTART IDENTITY CASCADE;`,
  );
  await AppDataSource.query(`UPDATE users SET nlp_profile = NULL;`);
  console.log("Старі дані POI та застарілі профілі очищено.");

  // 2. Опціонально підвантажуємо CSV з векторами (як фолбек, якщо в GeoJSON немає поля embedding)
  const vectorsMap = new Map<string, string>();
  const csvPath = path.join(
    import.meta.dirname,
    "../pgvector_items_export.csv",
  );

  if (fs.existsSync(csvPath)) {
    await new Promise((resolve, reject) => {
      fs.createReadStream(csvPath)
        .pipe(csv())
        .on("data", (data) => {
          const recordId = data.id || data.osm_id;
          if (recordId && data.embedding) {
            vectorsMap.set(String(recordId), data.embedding);
          }
        })
        .on("end", resolve)
        .on("error", reject);
    });
    console.log(`Завантажено ${vectorsMap.size} векторів із CSV.`);
  }

  // 3. Читаємо згенерований файл pois_for_backend.geojson
  const geoJsonPath = path.join(
    import.meta.dirname,
    "../pois_for_backend.geojson",
  );
  const rawData = fs.readFileSync(geoJsonPath, "utf8");
  const geoJson = JSON.parse(rawData);

  let batch: PointOfInterest[] = [];
  const BATCH_SIZE = 500;
  let totalSaved = 0;

  for (const feature of geoJson.features) {
    const props = feature.properties || {};
    const geom = feature.geometry;

    const rawId = props.id || feature.id || props.raw_id;
    if (!rawId) {
      console.warn(`Пропущено об'єкт без ID! Назва: ${props.name}`);
      continue;
    }

    const id = String(rawId);
    const embedding = props.embedding || vectorsMap.get(id);

    if (!embedding) {
      console.warn(`Пропущено об'єкт ${id}: не знайдено 64-D вектора`);
      continue;
    }

    // --- ФІКС ПОМИЛКИ ТУТ ---
    let formattedEmbedding: string;

    if (Array.isArray(embedding)) {
      // Якщо це вже масив (з GeoJSON), перетворюємо на рядок виду '[1,2,3]'
      formattedEmbedding = `[${embedding.join(",")}]`;
    } else if (typeof embedding === "string") {
      // Якщо це рядок з CSV, перевіряємо наявність дужок
      const trimmed = embedding.trim();
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        formattedEmbedding = trimmed;
      } else {
        // Якщо дужок немає (ваша ситуація), додаємо їх
        formattedEmbedding = `[${trimmed}]`;
      }
    } else {
      console.warn(`Пропущено об'єкт ${id}: невідомий формат вектора`);
      continue;
    }
    // -------------------------

    const photoUrl =
      props.photo_url && String(props.photo_url).trim() !== ""
        ? String(props.photo_url).trim()
        : null;

    const poi = poiRepo.create({
      id,
      name: props.name,
      primary_category: props.primary_category,
      region_name: props.region_name || null,
      quality_tier: Number(props.quality_tier) || 3,
      popularity_score: parseFloat(props.popularity_score) || 0,
      area_log: parseFloat(props.area_log) || 0,
      effort_level: props.effort_level || "medium",
      is_indoor: parseInt(props.is_indoor, 10) || 0,
      geo_hash: props.geo_hash || null,
      description: props.description || props.ml_text || null,
      ml_text: props.ml_text || null,
      photo_url: photoUrl,
      has_photo:
        Boolean(photoUrl) ||
        props.has_photo === "True" ||
        props.has_photo === true,
      coordinates: geom,
      embedding: formattedEmbedding,
    });

    batch.push(poi);

    if (batch.length >= BATCH_SIZE) {
      await poiRepo.save(batch);
      totalSaved += batch.length;
      console.log(
        `Збережено ${totalSaved} / ${geoJson.features.length} об'єктів...`,
      );
      batch = [];
    }
  }

  if (batch.length > 0) {
    await poiRepo.save(batch);
    totalSaved += batch.length;
  }

  console.log(`✅ Seeding завершено! Успішно додано ${totalSaved} локацій.`);
  process.exit(0);
}

runSeeder().catch((err) => {
  console.error("Помилка під час сідінгу:", err);
  process.exit(1);
});
