
import React, { useState, useRef, useEffect } from "react";
import { useParams } from "react-router-dom";
import { enablePushNotifications } from "../services/pushNotifications";
import { apiRequest } from "../utils/api";

export default function GuardianNotificationSetup() {
    const { token } = useParams();

    const verificationStarted = useRef(false);

    const [setupToken, setSetupToken] = useState("");
    const [message, setMessage] = useState("Verifying your email...");
    const [verified, setVerified] = useState(false);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (verificationStarted.current) return;

        verificationStarted.current = true;

        const verify = async () => {
            console.log("Guardian token received:", !!token);

            if (!token) {
                setMessage("Verification token is missing.");
                return;
            }

            try {
                console.log("Calling verification API...");

                const data = await apiRequest(
                    `/guardians/verify/${encodeURIComponent(token)}`,
                    { method: "POST" }
                );

                console.log("Verification response:", data);

                if (!data?.success || !data?.pushSetupToken) {
                    throw new Error(data?.message || "Verification failed.");
                }

                setSetupToken(data.pushSetupToken);
                setVerified(true);
                setMessage("Your email has been verified successfully!");

            } catch (error) {
                console.error("Guardian verification error:", error);

                setMessage(
                    error.message || "Verification link is invalid or expired."
                );
            }
        };

        verify();
    }, [token]);

    const handleEnable = async () => {
        try {
            setLoading(true);

            await enablePushNotifications(setupToken);

            setMessage("SOS notifications enabled successfully!");

        } catch (error) {
            console.error("Push notification error:", error);
            setMessage(error.message || "Could not enable notifications.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-pink-50 p-6">
            <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">

                <h1 className="text-2xl font-bold text-[#8B4A6A] mb-4">
                    PinkAlert Guardian
                </h1>

                <p className="text-gray-600 mb-6">{message}</p>

                {verified && (
                    <button
                        onClick={handleEnable}
                        disabled={loading}
                        className="bg-[#8B4A6A] text-white px-6 py-3 rounded-xl font-semibold disabled:opacity-50"
                    >
                        {loading ? "Enabling..." : "Enable SOS Notifications"}
                    </button>
                )}

            </div>
        </div>
    );
}
