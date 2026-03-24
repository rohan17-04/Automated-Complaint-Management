const mysql = require("mysql2");
const bcrypt = require("bcryptjs");

const pool = mysql.createPool({
    host: "localhost",
    user: "root",
    password: "rohan366", // your MySQL password
    database: "campuscare",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

console.log("Starting user insert...");

for (let i = 1; i <= 750; i++) {
    const roll = `24CSE${String(i).padStart(3, "0")}`;
    const hashedPassword = bcrypt.hashSync(roll, 10);

    pool.query(
        "INSERT INTO users (username, password, first_login) VALUES (?, ?, TRUE)",
        [roll, hashedPassword],
        (err) => {
            if (err) console.log(err.message);
        }
    );
}

setTimeout(() => {
    console.log("Users 24CSE001 to 24CSE750 inserted");
    pool.end();
}, 3000);
