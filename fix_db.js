const mysql = require("mysql2");

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "rohan366",
    database: "campuscare"
});

db.connect();

const queries = [
    "ALTER TABLE complaints ADD COLUMN rating INT DEFAULT NULL",
    "ALTER TABLE complaints ADD COLUMN review TEXT DEFAULT NULL",
    "ALTER TABLE staff ADD COLUMN contact_number VARCHAR(20) DEFAULT NULL",
    "ALTER TABLE staff ADD COLUMN work VARCHAR(255) DEFAULT NULL",
    "ALTER TABLE staff ADD COLUMN status ENUM('active', 'deactivated') DEFAULT 'active'"
];

let completed = 0;
queries.forEach(q => {
    db.query(q, (err) => {
        if (err && err.code !== 'ER_DUP_FIELDNAME') {
            console.error("Failed:", q, err);
        } else {
            console.log("Success or Dup:", q);
        }
        completed++;
        if (completed === queries.length) process.exit(0);
    });
});
