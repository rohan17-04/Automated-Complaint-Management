const mysql = require("mysql2");
const bcrypt = require("bcryptjs");

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "rohan366",
    database: "campuscare"
    // multipleStatements: true // Not needed if running queries sequentially, but good for raw SQL files.
});

db.connect((err) => {
    if (err) {
        console.error("DB connection error:", err);
        process.exit(1);
    }
    console.log("MySQL connected");
    
    // We will use promises to avoid callback hell
    const promiseQuery = (sql, args) => {
        return new Promise((resolve, reject) => {
            db.query(sql, args, (err, results, fields) => {
                if (err) return reject(err);
                resolve(results);
            });
        });
    };

    async function setupDB() {
        try {
            console.log("Creating admins table...");
            await promiseQuery(`
                CREATE TABLE IF NOT EXISTS admins (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(255) UNIQUE NOT NULL,
                    password VARCHAR(255) NOT NULL
                )
            `);

            console.log("Creating staff table...");
            await promiseQuery(`
                CREATE TABLE IF NOT EXISTS staff (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(255) UNIQUE NOT NULL,
                    password VARCHAR(255) NOT NULL,
                    name VARCHAR(255) NOT NULL
                )
            `);

            console.log("Creating complaints table...");
            await promiseQuery(`
                CREATE TABLE IF NOT EXISTS complaints (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    student_roll VARCHAR(255) NOT NULL,
                    student_name VARCHAR(255) NOT NULL,
                    type VARCHAR(100) NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    description TEXT NOT NULL,
                    status ENUM('Pending', 'Assigned', 'Done', 'Rejected') DEFAULT 'Pending',
                    assigned_staff_id INT,
                    created_date DATE NOT NULL,
                    created_time TIME NOT NULL,
                    FOREIGN KEY (student_roll) REFERENCES users(username) ON DELETE CASCADE,
                    FOREIGN KEY (assigned_staff_id) REFERENCES staff(id) ON DELETE SET NULL
                )
            `);

            // Seed an Admin and a Staff member to test
            const adminPass = bcrypt.hashSync("admin123", 10);
            const staffPass = bcrypt.hashSync("staff123", 10);

            console.log("Seeding default admin and staff (if they don't exist)...");
            
            // Insert or Ignore (MySQL syntax)
            await promiseQuery(`
                INSERT IGNORE INTO admins (username, password) 
                VALUES ('admin', ?)
            `, [adminPass]);

            await promiseQuery(`
                INSERT IGNORE INTO staff (username, password, name) 
                VALUES ('staff1', ?, 'Sample Staff Member 1')
            `, [staffPass]);

            console.log("Database schema setup complete!");
        } catch (error) {
            console.error("Error setting up DB:", error);
        } finally {
            db.end();
        }
    }

    setupDB();
});
