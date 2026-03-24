const express = require("express");
const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const path = require("path");

const app = express();

/* ---------- middleware ---------- */
app.use(express.static("public")); // ONLY public files

app.get("/", (req, res) => {
    res.sendFile(__dirname + "/public/formp1.html");
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
    session({
        secret: "campuscare_secret",
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 24 * 60 * 60 * 1000 } // 1 day
    })
);

/* ---------- database ---------- */
const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "rohan366",
    database: "campuscare"
});

db.connect((err) => {
    if (err) {
        console.log("DB connection error:", err);
    } else {
        console.log("MySQL connected");

        // Auto-initialize required tables
        const initQueries = [
            `CREATE TABLE IF NOT EXISTS admins (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL
            )`,
            `CREATE TABLE IF NOT EXISTS staff (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                name VARCHAR(255) NOT NULL,
                contact_number VARCHAR(20) DEFAULT NULL,
                work VARCHAR(255) DEFAULT NULL,
                status ENUM('active', 'deactivated') DEFAULT 'active'
            )`,
            `CREATE TABLE IF NOT EXISTS complaints (
                id INT AUTO_INCREMENT PRIMARY KEY,
                student_roll VARCHAR(255) NOT NULL,
                student_name VARCHAR(255) NOT NULL,
                type VARCHAR(100) NOT NULL,
                title VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                status ENUM('Pending', 'Assigned', 'Done', 'Rejected') DEFAULT 'Pending',
                staff_status ENUM('Assigned', 'Done') DEFAULT NULL,
                assigned_staff_id INT,
                rejection_reason TEXT DEFAULT NULL,
                rating INT DEFAULT NULL,
                review TEXT DEFAULT NULL,
                created_date DATE NOT NULL,
                created_time TIME NOT NULL,
                FOREIGN KEY (student_roll) REFERENCES users(username) ON DELETE CASCADE,
                FOREIGN KEY (assigned_staff_id) REFERENCES staff(id) ON DELETE SET NULL
            )`
        ];

        initQueries.forEach(q => {
            db.query(q, (e) => {
                if (e && e.code !== 'ER_DUP_KEY') console.error("Table creation error:", e.message);
            });
        });

        // Ensure users table exists with name/email columns
        db.query(`CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255) UNIQUE NOT NULL,
            password VARCHAR(255) NOT NULL,
            first_login BOOLEAN DEFAULT TRUE,
            name VARCHAR(255) DEFAULT '',
            email VARCHAR(255) DEFAULT ''
        )`, (err) => {
            if (err) console.error("Error creating users table:", err.message);

            // Add name and email columns safely if they don't exist
            db.query("ALTER TABLE users ADD COLUMN name VARCHAR(255) DEFAULT '', ADD COLUMN email VARCHAR(255) DEFAULT ''", (err2) => {
                // Ignore ER_DUP_FIELDNAME error silently
            });

            // Add columns safely to complaints if they don't exist
            const complaintAlters = [
                "ALTER TABLE complaints ADD COLUMN rejection_reason TEXT DEFAULT NULL",
                "ALTER TABLE complaints ADD COLUMN rating INT DEFAULT NULL",
                "ALTER TABLE complaints ADD COLUMN review TEXT DEFAULT NULL"
            ];
            complaintAlters.forEach(q => db.query(q, () => {}));

            // Add new staff columns safely to staff table if they don't exist
            const staffAlters = [
                "ALTER TABLE staff ADD COLUMN contact_number VARCHAR(20) DEFAULT NULL",
                "ALTER TABLE staff ADD COLUMN work VARCHAR(255) DEFAULT NULL",
                "ALTER TABLE staff ADD COLUMN status ENUM('active', 'deactivated') DEFAULT 'active'"
            ];
            staffAlters.forEach(q => db.query(q, () => {}));
        });

        // Ensure default admin exists
        const adminPass = bcrypt.hashSync("admin123", 10);
        db.query(`INSERT IGNORE INTO admins (username, password) VALUES ('admin', ?)`, [adminPass]);
    }
});

/* ---------- AUTH CHECK ---------- */
function isLoggedIn(req, res, next) {
    if (req.session.username) {
        next();
    } else {
        res.redirect("/formp1.html"); // login page
    }
}

/* ---------- LOGIN ---------- */
app.post("/login", (req, res) => {
    // We expect 'role' to be sent from the frontend radio buttons: "student", "admin", or "staff"
    const { username, password, role } = req.body;

    if (!username || !password || !role) {
        return res.status(400).json({ success: false, message: "Username, password, or role missing" });
    }

    let tableName = "users";
    if (role === "admin") tableName = "admins";
    if (role === "staff") tableName = "staff";

    db.query(
        `SELECT * FROM ?? WHERE username = ?`, // safely substitute table name and value
        [tableName, username],
        (err, result) => {
            if (err) {
                console.log(err);
                return res.status(500).json({ success: false, message: "Database error" });
            }

            if (result.length === 0) {
                return res.status(401).json({ success: false, message: "Invalid username or password" });
            }

            const user = result[0];
            const valid = bcrypt.compareSync(password, user.password);

            if (!valid) {
                return res.status(401).json({ success: false, message: "Invalid username or password" });
            }

            // store session securely
            req.session.username = username;
            req.session.role = role;
            req.session.userId = user.id; // needed for staff & student
            if (role === "staff") req.session.name = user.name;

            // Route based on role
            let redirectUrl = "";
            if (role === "admin") {
                redirectUrl = "/adminPortal.html";
            } else if (role === "staff") {
                redirectUrl = "/staffPortal.html";
            } else {
                // student logic
                if (user.first_login) {
                    redirectUrl = "/changePassword.html";
                } else {
                    redirectUrl = "/portal";
                }
            }
            res.json({ success: true, redirect: redirectUrl });
        }
    );
});

/* ---------- LOGOUT ---------- */
app.get("/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error("Error destroying session:", err);
            return res.status(500).send("Could not log out.");
        }
        res.redirect("/");
    });
});

/* ---------- CHANGE PASSWORD ---------- */
app.post("/change-password", isLoggedIn, (req, res) => {
    const { newPassword, confirmPassword, name, email } = req.body;

    if (newPassword !== confirmPassword) {
        return res.status(400).send("Passwords do not match. <a href='/changePassword.html'>Go back</a>");
    }

    const hashed = bcrypt.hashSync(newPassword, 10);

    let tableName = "users";
    if (req.session.role === "admin") tableName = "admins";
    if (req.session.role === "staff") tableName = "staff";

    let updateQuery;
    let queryParams;

    if (tableName === "users") {
        if (!name || !email) {
            return res.status(400).send("Name and Email are required for first login setup. <a href='/changePassword.html'>Go back</a>");
        }
        updateQuery = "UPDATE users SET password = ?, name = ?, email = ?, first_login = FALSE WHERE username = ?";
        queryParams = [hashed, name, email, req.session.username];
    } else {
        updateQuery = "UPDATE ?? SET password = ? WHERE username = ?";
        queryParams = [tableName, hashed, req.session.username];
    }

    db.query(updateQuery, queryParams, (err) => {
        if (err) {
            console.error(err);
            return res.status(500).send("Database error updating password");
        }

        // Redirect to appropriate portal after password change
        if (req.session.role === "admin") {
            res.redirect("/adminPortal.html");
        } else if (req.session.role === "staff") {
            res.redirect("/staffPortal.html");
        } else {
            res.redirect("/portal");
        }
    });
});

/* ---------- MIDDLEWARE FOR ROLES ---------- */
function isAdmin(req, res, next) {
    if (req.session.role === "admin") next();
    else res.status(403).send("Forbidden: Admin only");
}

function isStaff(req, res, next) {
    if (req.session.role === "staff") next();
    else res.status(403).send("Forbidden: Staff only");
}

/* ---------- SECURED COMPLAINT PORTAL ---------- */
app.get("/portal", isLoggedIn, (req, res) => {
    res.sendFile(
        path.join(__dirname, "protected", "stPortalp1.html")
    );
});

/* ---------- ADMIN & STAFF PORTALS ---------- */
app.get("/adminPortal.html", isLoggedIn, isAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, "protected", "adminPortal.html"));
});

app.get("/staffPortal.html", isLoggedIn, isStaff, (req, res) => {
    res.sendFile(path.join(__dirname, "protected", "staffPortal.html"));
});

/* ---------- STUDENT APIs ---------- */
app.post("/submit-complaint", isLoggedIn, (req, res) => {
    const { type, complaintitle, complain } = req.body;

    // Use req.session.username for the student roll number securely
    const studentRoll = req.session.username;

    db.query("SELECT name FROM users WHERE username = ?", [studentRoll], (err, results) => {
        if (err) {
            console.log(err);
            return res.status(500).send("Database error while fetching profile");
        }

        const studentName = results.length > 0 && results[0].name ? results[0].name : "Unknown Student";

        const date = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        const time = new Date().toTimeString().split(' ')[0]; // HH:MM:SS

        db.query(
            "INSERT INTO complaints (student_roll, student_name, type, title, description, created_date, created_time) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [studentRoll, studentName, type, complaintitle, complain, date, time],
            (err2) => {
                if (err2) {
                    console.log(err2);
                    return res.status(500).send("Failed to submit complaint");
                }
                res.redirect("/portal");
            }
        );
    });
});

app.get("/api/my-complaints", isLoggedIn, (req, res) => {
    db.query(
        "SELECT * FROM complaints WHERE student_roll = ? ORDER BY created_date DESC, created_time DESC",
        [req.session.username],
        (err, results) => {
            if (err) return res.status(500).send("Database error");
            res.json(results);
        }
    );
});

app.get("/api/my-profile", isLoggedIn, (req, res) => {
    db.query("SELECT name, email FROM users WHERE username = ?", [req.session.username], (err, userResult) => {
        if (err) return res.status(500).send("Database error");
        const user = userResult[0] || {};

        db.query("SELECT status, COUNT(*) as count FROM complaints WHERE student_roll = ? GROUP BY status", [req.session.username], (err2, statsResult) => {
            if (err2) return res.status(500).send("Database error 2");

            let total = 0; let done = 0; let rejected = 0;
            statsResult.forEach(row => {
                total += row.count;
                if (row.status === 'Done') done += row.count;
                if (row.status === 'Rejected') rejected += row.count;
            });

            res.json({
                name: user.name || '',
                email: user.email || '',
                totalComplaints: total,
                doneComplaints: done,
                rejectedComplaints: rejected
            });
        });
    });
});

app.post("/api/update-profile", isLoggedIn, (req, res) => {
    const { name, email } = req.body;
    if (!name || !email) return res.status(400).send("Name and email are required");

    db.query("SELECT name, email FROM users WHERE username = ?", [req.session.username], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length > 0) {
            const user = results[0];
            if ((!user.name || user.name.trim() === '') || (!user.email || user.email.trim() === '')) {
                db.query("UPDATE users SET name = ?, email = ? WHERE username = ?", [name, email, req.session.username], (err2) => {
                    if (err2) return res.status(500).send("Failed to update profile");
                    res.send("Profile updated successfully");
                });
            } else {
                res.status(403).send("Profile can only be updated once");
            }
        }
    });
});

app.post("/api/change-password-secure", isLoggedIn, (req, res) => {
    const { oldPassword, newPassword, confirmPassword } = req.body;
    if (newPassword !== confirmPassword) {
        return res.status(400).send("New passwords do not match");
    }

    let tableName = "users";
    if (req.session.role === "admin") tableName = "admins";
    if (req.session.role === "staff") tableName = "staff";

    db.query(`SELECT password FROM ${tableName} WHERE username = ?`, [req.session.username], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("User not found");

        const isValid = bcrypt.compareSync(oldPassword, results[0].password);
        if (!isValid) return res.status(401).send("Incorrect previous password");

        const hashed = bcrypt.hashSync(newPassword, 10);
        db.query(`UPDATE ${tableName} SET password = ? WHERE username = ?`, [hashed, req.session.username], (err2) => {
            if (err2) return res.status(500).send("Failed to update password");
            res.send("Password changed successfully");
        });
    });
});

/* ---------- STUDENT APIs ---------- */
app.post("/api/student/submit-review", isLoggedIn, (req, res) => {
    const { complaintId, rating, review } = req.body;
    db.query("UPDATE complaints SET rating = ?, review = ? WHERE id = ? AND student_roll = ? AND status = 'Done'", 
        [rating, review, complaintId, req.session.username], 
        (err) => {
            if (err) {
                console.error(err);
                return res.status(500).send("Database error updating review");
            }
            res.send("Review submitted successfully");
        }
    );
});

/* ---------- ADMIN APIs ---------- */
app.get("/api/admin/complaints", isLoggedIn, isAdmin, (req, res) => {
    db.query(
        "SELECT c.*, s.name as staff_name FROM complaints c LEFT JOIN staff s ON c.assigned_staff_id = s.id ORDER BY c.created_date DESC, c.created_time DESC",
        (err, results) => {
            if (err) return res.status(500).send("Database error");
            res.json(results);
        }
    );
});

app.get("/api/admin/staff-list", isLoggedIn, isAdmin, (req, res) => {
    const query = `
        SELECT s.id, s.username, s.name, s.contact_number, s.work, s.status, 
               AVG(c.rating) as overall_rating,
               COUNT(c.id) as total_assigned,
               SUM(IF(c.status='Done', 1, 0)) as done_assigned,
               SUM(IF(c.status='Assigned', 1, 0)) as current_assigned,
               SUM(IF(c.status='Rejected', 1, 0)) as rejected_assigned
        FROM staff s 
        LEFT JOIN complaints c ON s.id = c.assigned_staff_id 
        GROUP BY s.id
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).send("Database error");
        res.json(results);
    });
});

app.post("/api/admin/assign", isLoggedIn, isAdmin, (req, res) => {
    const { complaintId, staffId } = req.body;
    db.query(
        "UPDATE complaints SET assigned_staff_id = ?, status = 'Assigned' WHERE id = ?",
        [staffId, complaintId],
        (err) => {
            if (err) return res.status(500).send("Database error");
            res.send("Assigned successfully");
        }
    );
});

app.post("/api/admin/status", isLoggedIn, isAdmin, (req, res) => {
    const { complaintId, status, rejection_reason } = req.body;
    db.query("SELECT status FROM complaints WHERE id = ?", [complaintId], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("Complaint not found");
        
        const currentStatus = results[0].status;
        if (currentStatus === 'Done' || currentStatus === 'Rejected') {
            return res.status(400).send("Cannot change status as it is already Done or Rejected");
        }

        let query = "UPDATE complaints SET status = ?";
        let params = [status];

        if (status === 'Rejected') {
            query += ", rejection_reason = ?";
            params.push(rejection_reason || null);
        }

        query += " WHERE id = ?";
        params.push(complaintId);

        db.query(query, params, (err) => {
            if (err) return res.status(500).send("Database error");
            res.send("Status updated");
        });
    });
});

app.post("/api/admin/add-staff", isLoggedIn, isAdmin, (req, res) => {
    const { username, password, name, contact_number, work } = req.body;
    const hashed = bcrypt.hashSync(password, 10);
    db.query(
        "INSERT INTO staff (username, password, name, contact_number, work) VALUES (?, ?, ?, ?, ?)",
        [username, hashed, name, contact_number, work],
        (err) => {
            if (err) return res.status(500).send("Error adding staff");
            res.send("Staff added successfully");
        }
    );
});

app.post("/api/admin/add-student", isLoggedIn, isAdmin, (req, res) => {
    const { username, password } = req.body;
    const hashed = bcrypt.hashSync(password, 10);
    db.query(
        "INSERT INTO users (username, password, first_login) VALUES (?, ?, TRUE)",
        [username, hashed],
        (err) => {
            if (err) return res.status(500).send("Error adding student");
            res.send("Student added successfully");
        }
    );
});

app.delete("/api/admin/remove-staff/:id", isLoggedIn, isAdmin, (req, res) => {
    const staffId = req.params.id;
    db.query("DELETE FROM staff WHERE id = ?", [staffId], (err) => {
        if (err) return res.status(500).send("Database error removing staff");
        res.send("Staff removed successfully");
    });
});

app.post("/api/admin/toggle-staff-status/:id", isLoggedIn, isAdmin, (req, res) => {
    const staffId = req.params.id;
    db.query("UPDATE staff SET status = IF(status='active', 'deactivated', 'active') WHERE id = ?", [staffId], (err) => {
        if (err) return res.status(500).send("Database error toggling staff status");
        res.send("Staff status toggled successfully");
    });
});

/* ---------- STAFF APIs ---------- */
app.get("/api/staff/my-profile", isLoggedIn, isStaff, (req, res) => {
    db.query(
        `SELECT s.name, s.contact_number, s.work, AVG(c.rating) as overall_rating 
         FROM staff s 
         LEFT JOIN complaints c ON s.id = c.assigned_staff_id AND c.rating IS NOT NULL 
         WHERE s.id = ? GROUP BY s.id`,
        [req.session.userId],
        (err, results) => {
            if (err || results.length === 0) return res.status(500).send("Database error");
            res.json(results[0]);
        }
    );
});
app.get("/api/staff/complaints", isLoggedIn, isStaff, (req, res) => {
    db.query(
        "SELECT * FROM complaints WHERE assigned_staff_id = ? ORDER BY created_date DESC, created_time DESC",
        [req.session.userId], // userId was set in login
        (err, results) => {
            if (err) return res.status(500).send("Database error");
            res.json(results);
        }
    );
});

app.post("/api/staff/status", isLoggedIn, isStaff, (req, res) => {
    const { complaintId, status, rejection_reason } = req.body;
    
    db.query("SELECT status FROM complaints WHERE id = ? AND assigned_staff_id = ?", [complaintId, req.session.userId], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("Complaint not found or not assigned to you");
        
        const currentStatus = results[0].status;
        if (currentStatus === 'Done' || currentStatus === 'Rejected') {
            return res.status(400).send("Cannot change status as it is already Done or Rejected");
        }

        let query = "UPDATE complaints SET status = ?";
        let params = [status];

        if (status === 'Rejected') {
            query += ", rejection_reason = ?";
            params.push(rejection_reason || null);
        }

        query += " WHERE id = ? AND assigned_staff_id = ?";
        params.push(complaintId, req.session.userId);

        db.query(query, params, (err) => {
            if (err) {
                console.error("Staff status update error:", err);
                return res.status(500).send("Database error");
            }
            res.send("Status updated");
        });
    });
});

/* ---------- FORGOT PASSWORD APIs ---------- */

const nodemailer = require("nodemailer");

// Configure nodemailer for testing/demo (You'd use real SMTP credentials for production)
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: 'gietucampuscare366@gmail.com', // <-- Replace with your real Gmail address
        pass: 'ngjnftgtulopuhcb'     // <-- Replace with your 16-character App Password
    }
});

app.post("/api/forgot-password/request", (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).send("Username is required");

    db.query("SELECT * FROM users WHERE username = ?", [username], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("User not found");

        const user = results[0];

        if (user.first_login) {
            return res.json({ success: true, message: "Your password is the same as your username." });
        }

        if (!user.email) {
            return res.status(400).send("No email found for this user. Please contact admin.");
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Use MySQL's native DATE_ADD to cleanly set expiry 5 mins from now
        db.query("UPDATE users SET otp_code = ?, otp_expiry = DATE_ADD(NOW(), INTERVAL 5 MINUTE) WHERE username = ?", [otp, username], (updateErr) => {
            if (updateErr) return res.status(500).send("Database error saving OTP");

            const mailOptions = {
                from: "campuscare@demo.com",
                to: user.email,
                subject: "CampusCare Password Reset OTP",
                text: `Your OTP for password reset is: ${otp}. It is valid for 5 minutes.`
            };

            transporter.sendMail(mailOptions, (error, info) => {
                if (error) {
                    console.error("Error sending email:", error);
                    return res.status(500).send("Failed to send OTP email.");
                }
                res.json({ success: true, requireOtp: true, message: "OTP sent to your registered email address." });
            });
        });
    });
});

app.post("/api/forgot-password/verify", (req, res) => {
    const { username, otp } = req.body;

    db.query("SELECT otp_code, otp_expiry > NOW() as is_valid FROM users WHERE username = ?", [username], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("User not found");

        const user = results[0];

        if (!user.otp_code) {
            return res.status(400).send("No active OTP session found.");
        }

        if (!user.is_valid) {
            db.query("UPDATE users SET otp_code = NULL, otp_expiry = NULL WHERE username = ?", [username]);
            return res.status(400).send("OTP has expired. Please request a new one.");
        }

        if (user.otp_code !== otp) {
            return res.status(400).send("Invalid OTP.");
        }

        res.json({ success: true, message: "OTP Verified. You may now reset your password." });
    });
});

app.post("/api/forgot-password/reset", (req, res) => {
    const { username, otp, newPassword, confirmPassword } = req.body;

    if (newPassword !== confirmPassword) {
        return res.status(400).send("Passwords do not match.");
    }

    db.query("SELECT otp_code, otp_expiry > NOW() as is_valid FROM users WHERE username = ?", [username], (err, results) => {
        if (err) return res.status(500).send("Database error");
        if (results.length === 0) return res.status(404).send("User not found");

        const user = results[0];

        if (!user.otp_code || user.otp_code !== otp || !user.is_valid) {
            return res.status(400).send("Invalid or expired session. Please start over.");
        }

        const hashed = bcrypt.hashSync(newPassword, 10);

        db.query("UPDATE users SET password = ?, otp_code = NULL, otp_expiry = NULL WHERE username = ?", [hashed, username], (err2) => {
            if (err2) return res.status(500).send("Database error resetting password");

            res.json({ success: true, message: "Password reset successful. You can now login." });
        });
    });
});

/* ---------- SERVER ---------- */
app.listen(3000, () => {
    console.log("Server running at http://localhost:3000");
});
