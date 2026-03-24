const mysql = require("mysql2");

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "rohan366",
    database: "campuscare"
});

db.connect();

const query = `
    SELECT s.id, s.username, s.name, s.contact_number, s.work, s.status, 
           AVG(c.rating) as overall_rating,
           COUNT(c.id) as total_assigned,
           SUM(IF(c.status='Done', 1, 0)) as done_assigned,
           SUM(IF(c.status='Assigned', 1, 0)) as current_assigned,
           SUM(IF(c.status='Rejected', 1, 0)) as rejected_assigned
    FROM staff s 
    LEFT JOIN complaints c ON s.id = c.assigned_staff_id 
    GROUP BY s.id, s.username, s.name, s.contact_number, s.work, s.status
`;

db.query(query, (err, results) => {
    if (err) {
        console.error("Query failed:", err.message);
    } else {
        console.log("Query succeeded:", results);
    }
    process.exit(0);
});
