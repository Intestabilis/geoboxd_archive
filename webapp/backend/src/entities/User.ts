import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
} from "typeorm";
import { Interaction } from "./Interaction.js";

@Entity("users")
export class User {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({
    type: "varchar",
    length: 255,
    unique: true,
  })
  email!: string;

  @Column({
    type: "varchar",
    length: 255,
  })
  password_hash!: string;

  @Column({
    type: "varchar",
    length: 100,
  })
  username!: string;

  @Column({
    type: "vector",
    length: 384,
    nullable: true,
  })
  nlp_profile!: string;

  @CreateDateColumn({
    type: "timestamp",
  })
  created_at!: Date;

  @OneToMany(() => Interaction, (interaction) => interaction.user)
  interactions!: Interaction[];
}
