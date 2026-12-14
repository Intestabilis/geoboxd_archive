import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { AppDataSource } from "../data-source.js";
import { User } from "../entities/User.js";

const JWT_SECRET = process.env.JWT_SECRET || "super-secret-dev-key";

export class AuthService {
  private userRepository = AppDataSource.getRepository(User);

  async register(data: any) {
    const existingUser = await this.userRepository.findOne({
      where: { email: data.email },
    });
    if (existingUser) {
      throw new Error("Користувач з таким email вже існує");
    }

    const password_hash = await bcrypt.hash(data.password, 10);

    const user = this.userRepository.create({
      email: data.email,
      username: data.username,
      password_hash,
    });

    await this.userRepository.save(user);

    return this.generateToken(user.id);
  }

  async login(data: any) {
    const user = await this.userRepository.findOne({
      where: { email: data.email },
    });
    if (!user) {
      throw new Error("Невірний email або пароль");
    }

    const isPasswordValid = await bcrypt.compare(
      data.password,
      user.password_hash,
    );
    if (!isPasswordValid) {
      throw new Error("Невірний email або пароль");
    }

    return {
      token: this.generateToken(user.id),
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
      },
    };
  }

  private generateToken(userId: string) {
    return jwt.sign({ userId }, JWT_SECRET, { expiresIn: "7d" });
  }
}
