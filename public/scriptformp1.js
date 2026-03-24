const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

togglePassword.addEventListener("click", () => {
  // Toggle password visibility
  const type = passwordInput.getAttribute("type") === "password" ? "text" : "password";
  passwordInput.setAttribute("type", type);

  // Toggle eye / eye-slash icon
  togglePassword.classList.toggle("fa-eye");
  togglePassword.classList.toggle("fa-eye-slash");
});

// Captcha and Login Handling
const loginForm = document.getElementById('loginForm');
const captchaQuestionEl = document.getElementById('captchaQuestion');
const captchaAnswerEl = document.getElementById('captchaAnswer');
const loginErrorEl = document.getElementById('loginError');

let captchaCode = '';

function generateCaptcha() {
    const canvas = document.getElementById('captchaCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Set background with light blue-ish color matching typical captchas
    ctx.fillStyle = '#D3DFE3'; 
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Generate random 5 character alphanumeric string
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    captchaCode = '';
    for (let i = 0; i < 5; i++) {
        captchaCode += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    
    // Draw text with distortion
    const colors = ['#006666', '#003399', '#660000', '#333333', '#000066'];
    for (let i = 0; i < captchaCode.length; i++) {
        ctx.font = 'bold ' + (20 + Math.random() * 6) + 'px Georgia, serif';
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        
        ctx.save();
        ctx.translate(12 + (i * 18), 28);
        ctx.rotate((Math.random() - 0.5) * 0.4); // Random rotation
        ctx.fillText(captchaCode[i], 0, 0);
        ctx.restore();
    }
    
    // Draw interference lines
    for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.beginPath();
        ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.stroke();
    }

    if (captchaAnswerEl) {
        captchaAnswerEl.value = '';
    }
}

const captchaCanvasEl = document.getElementById('captchaCanvas');
if (captchaCanvasEl) {
    captchaCanvasEl.addEventListener('click', generateCaptcha);
}

if (loginForm) {
    generateCaptcha();

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        loginErrorEl.style.display = 'none';

        const userAnswer = captchaAnswerEl.value.trim();
        if (!userAnswer) {
            loginErrorEl.innerText = "The CaptchaCode field is required";
            loginErrorEl.style.display = 'block';
            generateCaptcha();
            return;
        }

        if (userAnswer.toLowerCase() !== captchaCode.toLowerCase()) {
            loginErrorEl.innerText = "Incorrect Captcha. Please try again.";
            loginErrorEl.style.display = 'block';
            generateCaptcha();
            return;
        }

        const formData = new FormData(loginForm);
        const data = Object.fromEntries(formData.entries());

        try {
            const response = await fetch('/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            const result = await response.json();

            if (result.success) {
                window.location.href = result.redirect;
            } else {
                loginErrorEl.innerText = result.message || "Invalid username or password";
                loginErrorEl.style.display = 'block';
                generateCaptcha();
            }
        } catch (err) {
            loginErrorEl.innerText = "An error occurred during login.";
            loginErrorEl.style.display = 'block';
            generateCaptcha();
        }
    });
}