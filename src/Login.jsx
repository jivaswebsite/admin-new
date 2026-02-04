import { useState } from "react";
import { db } from "./lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import bcrypt from "bcryptjs";
import { User, Lock, Loader2, AlertCircle } from "lucide-react";
import "./App.css";

export default function Login({ onLogin }) {
  const [credentials, setCredentials] = useState({
    identifier: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const usersRef = collection(db, "Users");
      const q = query(
        usersRef,
        where("username", "==", credentials.identifier),
      );
      const q2 = query(usersRef, where("email", "==", credentials.identifier));

      const [usernameSnapshot, emailSnapshot] = await Promise.all([
        getDocs(q),
        getDocs(q2),
      ]);

      let userDoc = null;
      if (!usernameSnapshot.empty) {
        userDoc = usernameSnapshot.docs[0];
      } else if (!emailSnapshot.empty) {
        userDoc = emailSnapshot.docs[0];
      }

      if (!userDoc) {
        setError("User not found");
        setLoading(false);
        return;
      }

      const userData = { id: userDoc.id, ...userDoc.data() };
      const isValidPassword = await bcrypt.compare(
        credentials.password,
        userData.password,
      );

      if (!isValidPassword) {
        setError("Invalid password");
        setLoading(false);
        return;
      }

      const { password, ...userWithoutPassword } = userData;
      // Create a simple token (for demo purposes)
      const token = btoa(JSON.stringify(userWithoutPassword));
      localStorage.setItem("adminToken", token);
      localStorage.setItem("adminUser", JSON.stringify(userWithoutPassword));

      onLogin(userWithoutPassword);
    } catch (err) {
      console.error("Login error:", err);
      setError("Login failed: " + err.message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-8">
        <div className="text-center mb-8">
          <div className="p-3 bg-blue-600 rounded-xl w-fit mx-auto mb-4">
            <User className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Login</h1>
          <p className="text-gray-500 mt-2">
            Enter your credentials to continue
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Username or Email
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                value={credentials.identifier}
                onChange={(e) =>
                  setCredentials((prev) => ({
                    ...prev,
                    identifier: e.target.value,
                  }))
                }
                placeholder="Enter username or email"
                className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="password"
                value={credentials.password}
                onChange={(e) =>
                  setCredentials((prev) => ({
                    ...prev,
                    password: e.target.value,
                  }))
                }
                placeholder="Enter password"
                className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
          </div>

          {error && (
            <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <span className="text-sm text-red-700">{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Logging in...</span>
              </>
            ) : (
              <span>Login</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
