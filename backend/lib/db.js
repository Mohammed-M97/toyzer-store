import mongoose from "mongoose";

const MAX_RETRIES = 5;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

mongoose.connection.on("disconnected", () => console.warn("MongoDB disconnected"));
mongoose.connection.on("reconnected", () => console.log("MongoDB reconnected"));
mongoose.connection.on("error", (error) => console.error("MongoDB error:", error.message));

export const isDbConnected = () => mongoose.connection.readyState === 1;

export const connectDB = async () => {
    if (!process.env.MONGO_URI) {
        console.error("MONGO_URI is not set");
        return false;
    }

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const conn = await mongoose.connect(process.env.MONGO_URI, {
                serverSelectionTimeoutMS: 10000,
            });
            console.log(`MongoDB Connected: ${conn.connection.host}`);
            return true;
        } catch (error) {
            console.error(`MongoDB connection failed (${attempt}/${MAX_RETRIES}): ${error.message}`);
            if (attempt < MAX_RETRIES) await wait(2000 * attempt);
        }
    }

    // don't exit, keep the server running so /api/health shows the problem
    return false;
};
