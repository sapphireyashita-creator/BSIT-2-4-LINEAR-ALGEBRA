from flask import Flask, jsonify, render_template, request

from calculate import calculate_rref

app = Flask(__name__)


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/rref", methods=["POST"])
def api_rref():
    data = request.get_json(silent=True) or {}
    try:
        result = calculate_rref(
            data.get("matrix"),
            augmented=bool(data.get("augmented", False)),
        )
    except ValueError as err:
        return jsonify(error=str(err)), 400
    return jsonify(result)


if __name__ == "__main__":
    app.run(debug=True)