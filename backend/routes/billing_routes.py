from flask import Blueprint, request, jsonify

billing_bp = Blueprint("billing", __name__)


@billing_bp.route("/calculate_bill", methods=["POST"])
def calculate_bill():
    data = request.json

    units = data["units"]
    price = data["price"]

    total = units * price

    return jsonify({"units": units, "price": price, "total_bill": total})