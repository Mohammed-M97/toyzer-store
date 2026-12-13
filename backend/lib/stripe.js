import Stripe from "stripe";
import dotenv from "dotenv";

dotenv.config();

// new Stripe() throws if the key is missing, which was crashing the whole server.
// now only the payment routes fail.
const notConfigured = () => {
    const error = new Error("Stripe is not configured");
    error.status = 503;
    return error;
};

export const stripe = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY)
    : new Proxy({}, { get() { throw notConfigured(); } });

if (!process.env.STRIPE_SECRET_KEY) {
    console.warn("STRIPE_SECRET_KEY is not set, payments will not work");
}
