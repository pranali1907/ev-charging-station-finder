from flask import Blueprint, request, jsonify
from database.db_connection import get_db

user_bp = Blueprint("users", __name__)


@user_bp.route("/register", methods=["POST"])
def register():
    data = request.json or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    password = (data.get("password") or "").strip()

    if not name or not email or not phone or not password:
        return jsonify({"message": "Name, email, phone, and password are required"}), 400

    db = get_db()

    existing_user = db.execute(
        "SELECT id FROM users WHERE lower(email)=?",
        (email,),
    ).fetchone()

    if existing_user:
        db.close()
        return jsonify({"message": "This email is already registered. Please log in."}), 400

    db.execute(
        "INSERT INTO users(name,email,password,phone) VALUES(?,?,?,?)",
        (name, email, password, phone),
    )

    user = db.execute(
        "SELECT id, name, email, phone FROM users WHERE lower(email)=?",
        (email,),
    ).fetchone()
    db.commit()
    db.close()

    return jsonify(
        {
            "message": "Registration successful",
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "phone": user["phone"],
            },
        }
    )


@user_bp.route("/login", methods=["POST"])
def login():
    data = request.json or {}
    email = (data.get("email") or "").strip().lower()
    password = (data.get("password") or "").strip()

    if not email or not password:
        return jsonify({"message": "Email and password are required"}), 400

    db = get_db()

    user = db.execute(
        "SELECT id, name, email, phone FROM users WHERE lower(email)=? AND password=?",
        (email, password),
    ).fetchone()

    db.close()

    if not user:
        return jsonify({"message": "Invalid email or password"}), 401

    return jsonify(
        {
            "message": "Login successful",
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "phone": user["phone"],
            },
        }
    )


@user_bp.route("/forgot-password", methods=["POST"])
def forgot_password():
    data = request.json or {}
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    new_password = (data.get("new_password") or "").strip()

    if not email or not phone or not new_password:
        return jsonify({"message": "Email, phone, and new password are required"}), 400

    db = get_db()
    user = db.execute(
        "SELECT id FROM users WHERE lower(email)=? AND phone=?",
        (email, phone),
    ).fetchone()

    if not user:
        db.close()
        return jsonify({"message": "User details not found"}), 404

    db.execute(
        "UPDATE users SET password=? WHERE id=?",
        (new_password, user["id"]),
    )
    db.commit()
    db.close()

    return jsonify({"message": "Password updated successfully. Please log in."})
