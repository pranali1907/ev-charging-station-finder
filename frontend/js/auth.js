function setMessage(message, isSuccess) {
  var box = document.getElementById("formMessage");
  if (!box) {
    alert(message);
    return;
  }

  box.textContent = message || "";
  box.style.color = isSuccess ? "#15703d" : "#b42318";
}

function registerUser() {
  var name = document.getElementById("name").value.trim();
  var email = document.getElementById("email").value.trim();
  var phone = document.getElementById("phone").value.trim();
  var password = document.getElementById("password").value.trim();

  fetch("/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: name,
      email: email,
      phone: phone,
      password: password,
    }),
  })
    .then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          throw new Error(data.message || "Registration failed");
        }
        return data;
      });
    })
    .then(function () {
      setMessage("Registration successful", true);
      setTimeout(function () {
        window.location.href = "/login.html";
      }, 800);
    })
    .catch(function (error) {
      setMessage(error.message || "Registration failed", false);
    });
}

function loginUser() {
  var email = document.getElementById("loginEmail").value.trim();
  var password = document.getElementById("loginPassword").value.trim();

  fetch("/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: email,
      password: password,
    }),
  })
    .then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          throw new Error(data.message || "Login failed");
        }
        return data;
      });
    })
    .then(function (data) {
      localStorage.setItem("evUser", JSON.stringify(data.user));
      setMessage("Login successful", true);
      setTimeout(function () {
        window.location.href = "/map.html";
      }, 600);
    })
    .catch(function (error) {
      setMessage(error.message || "Login failed", false);
    });
}

function forgotPassword() {
  var email = document.getElementById("forgotEmail").value.trim();
  var phone = document.getElementById("forgotPhone").value.trim();
  var newPassword = document.getElementById("newPassword").value.trim();

  fetch("/forgot-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: email,
      phone: phone,
      new_password: newPassword,
    }),
  })
    .then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          throw new Error(data.message || "Password update failed");
        }
        return data;
      });
    })
    .then(function (data) {
      setMessage(data.message || "Password updated", true);
      setTimeout(function () {
        window.location.href = "/login.html";
      }, 900);
    })
    .catch(function (error) {
      setMessage(error.message || "Password update failed", false);
    });
}
