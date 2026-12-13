import User from '../models/user.model.js';
import jwt from 'jsonwebtoken';
import { safeRedisGet, safeRedisSet, safeRedisDel, isRedisAvailable } from '../lib/redis.js';

const generateToken = (userId) => {
    const accessToken = jwt.sign({ userId }, process.env.JWT_ACCESS_TOKEN, {
        expiresIn: '15m',
    });
    const refreshToken = jwt.sign({ userId }, process.env.JWT_REFRESH_TOKEN, {
        expiresIn: '7d',
    });

    return { accessToken, refreshToken };
};

const refreshTokenKey = (userId) => `refreshToken:${userId}`;

const storeRefreshToken = async (userId, refreshToken) => {
    await safeRedisSet(refreshTokenKey(userId), refreshToken, 7 * 24 * 60 * 60); // 7 days
};

const setCookies = (res, accessToken, refreshToken) => {
    res.cookie("accessToken", accessToken, {
        httpOnly: true, // prevent XSS attacks, cross site scripting attack
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict", // prevents CSRF attack, cross-site request forgery attack
        maxAge: 15 * 60 * 1000, // 15 minutes
    });
    res.cookie("refreshToken", refreshToken, {
        httpOnly: true, // prevent XSS attacks, cross site scripting attack
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict", // prevents CSRF attack, cross-site request forgery attack
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
};

export const signup = async (req, res) => {
    const { name, email, password } = req.body;
    try {
        const userExists = await User.findOne({ email });
        if (userExists) {
            return res.status(400).json({ message: "User already exists" });
        }
        const user = await User.create({ name, email, password });

        // authenticate user 
        const { accessToken, refreshToken } = generateToken(user._id);
        await storeRefreshToken(user._id, refreshToken);

        setCookies(res, accessToken, refreshToken);

        res.status(201).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message });
    }
};

export const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });

        if (user && (await user.matchPassword(password))) {
            const { accessToken, refreshToken } = generateToken(user._id);
            await storeRefreshToken(user._id, refreshToken);

            setCookies(res, accessToken, refreshToken);

            res.status(200).json({
                user: {
                    _id: user._id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                }, message: "Logged in successfully"
            });

        }
        else {
            res.status(401).json({ message: "Invalid email or password" });
        }
    } catch (error) {
        console.error("Error in login controller", error.message);
        res.status(500).json({ message: error.message });
    }
};

export const logout = async (req, res) => {
    try {
        const refreshToken = req.cookies.refreshToken;

        if (refreshToken) {
            try {
                const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_TOKEN);
                await safeRedisDel(refreshTokenKey(decoded.userId));
            } catch (error) {
                // token expired or invalid, just clear the cookies
            }
        }

        res.clearCookie('accessToken');
        res.clearCookie('refreshToken');
        res.status(200).json({ message: "Logged out successfully" });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Server Error", error: error.message });
    }
};

export const refreshToken = async (req, res) => {
	try {
		const refreshToken = req.cookies.refreshToken;

		if (!refreshToken) {
			return res.status(401).json({ message: "No refresh token provided" });
		}

		const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_TOKEN);

		// if redis is down we can only check the signature
		if (isRedisAvailable()) {
			const storedToken = await safeRedisGet(refreshTokenKey(decoded.userId));
			if (storedToken !== refreshToken) {
				return res.status(401).json({ message: "Invalid refresh token" });
			}
		}

		const accessToken = jwt.sign({ userId: decoded.userId }, process.env.JWT_ACCESS_TOKEN, { expiresIn: "15m" });

		res.cookie("accessToken", accessToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 15 * 60 * 1000,
		});

		res.json({ message: "Token refreshed successfully" });
	} catch (error) {
		if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
			res.clearCookie("accessToken");
			res.clearCookie("refreshToken");
			return res.status(401).json({ message: "Invalid or expired refresh token" });
		}
		console.log("Error in refreshToken controller", error.message);
		res.status(500).json({ message: "Server error" });
	}
};

export const getProfile = async (req, res) => {
    try {
        res.json(req.user);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error", error: error.message });
    }
};