import { Entity, PrimaryColumn, Column, Index } from "typeorm";
import type { Point } from "geojson";

@Entity("points_of_interest")
export class PointOfInterest {
  @PrimaryColumn({ type: "varchar" })
  id!: string;

  @Column({ type: "varchar" })
  name!: string;

  @Column({ type: "varchar" })
  primary_category!: string;

  @Column({ type: "varchar", nullable: true })
  @Index()
  region_name!: string | null;

  @Column({ type: "int", default: 3 })
  quality_tier!: number;

  @Column({ type: "float", default: 0 })
  popularity_score!: number;

  @Column({ type: "float", default: 0 })
  area_log!: number;

  @Column({ type: "varchar", default: "medium" })
  effort_level!: string;

  @Column({ type: "int", default: 0 })
  is_indoor!: number;

  @Column({ type: "varchar", nullable: true })
  geo_hash!: string | null;

  @Column({ type: "text", nullable: true })
  description!: string | null;

  @Column({ type: "text", nullable: true })
  ml_text!: string | null;

  @Column({ type: "text", nullable: true })
  photo_url!: string | null;

  @Column({ type: "boolean", default: false })
  has_photo!: boolean;

  @Column({
    type: "geometry",
    spatialFeatureType: "Point",
    srid: 4326,
  })
  @Index({ spatial: true })
  coordinates!: Point;

  @Column({ type: "vector", length: 64, nullable: true })
  embedding!: string | null;
}
