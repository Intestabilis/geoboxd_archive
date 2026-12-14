import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from "typeorm";
import { User } from "./User.js";
import { PointOfInterest } from "./PointOfInterest.js";

@Entity("interactions")
@Unique(["user_id", "poi_id"])
export class Interaction {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "uuid" })
  user_id!: string;

  @Column({ type: "varchar" })
  poi_id!: string;

  @Column({ type: "int", nullable: true })
  rating!: number | null; // 1..5 or null

  @Column({ type: "text", nullable: true })
  comment!: string | null;

  @Column({ type: "boolean", default: false })
  in_travel_list!: boolean;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user!: User;

  @ManyToOne(() => PointOfInterest, { onDelete: "CASCADE" })
  @JoinColumn({ name: "poi_id" })
  poi!: PointOfInterest;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
