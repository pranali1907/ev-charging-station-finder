function calculateBill() {
  var units = Number(document.getElementById("units").value);
  var price = Number(document.getElementById("price").value);

  fetch("/calculate_bill", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },

    body: JSON.stringify({
      units: units,
      price: price,
    }),
  })
    .then(function (res) {
      return res.json();
    })
    .then(function (data) {
      document.getElementById("total").innerText = "Total Bill: Rs. " + data.total_bill.toFixed(2);
    });
}
