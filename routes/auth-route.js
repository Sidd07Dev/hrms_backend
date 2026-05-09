const router = require('express').Router();
const authController = require('../controllers/auth-controller');
const {auth} = require('../middlewares/auth-middleware');
const upload = require('../services/file-upload-service');

router.post('/login',authController.login);                 // Login
router.post('/forgot',authController.forgot);               // Forgot Password
router.patch('/reset',authController.reset);                // Reset Password
router.get('/logout',auth,authController.logout);           // Logout
router.get('/refresh',authController.refresh);              // Refresh Access Token
router.get('/me',auth,authController.me);                    // Logged In User
router.patch('/profile',auth,upload.single('profile'),authController.updateProfile);
router.patch('/change-password',auth,authController.changePassword);



module.exports = router;
