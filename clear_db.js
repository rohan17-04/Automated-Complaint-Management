const mysql = require("mysql2");

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "rohan366",
    database: "campuscare"
});

db.connect((err) => {
    if (err) {
        console.log("DB connection error:", err);
        process.exit(1);
    }
    console.log("MySQL connected");

    db.query("DELETE FROM complaints", (e1) => {
        if (e1) console.error("Error clearing complaints:", e1);
        else console.log("Complaints cleared.");

        db.query("ALTER TABLE complaints AUTO_INCREMENT = 1", () => {
            db.query("DELETE FROM staff", (e2) => {
                if (e2) console.error("Error clearing staff:", e2);
                else console.log("Staff cleared.");

                db.query("ALTER TABLE staff AUTO_INCREMENT = 1", () => {
                    console.log("Done.");
                    process.exit(0);
                });
            });
        });
    });
});
