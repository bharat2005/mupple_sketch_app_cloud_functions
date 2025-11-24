const {onCall,HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params")
const sgMail = require("@sendgrid/mail");
const admin = require("firebase-admin")
admin.initializeApp();
const db = admin.firestore()


const SENDGRID_API_KEY = defineSecret("SENDGRID_API_KEY")


exports.sendOtp = onCall(
    { secrets: [SENDGRID_API_KEY] },
    async({data}, context) => {

        sgMail.setApiKey(SENDGRID_API_KEY.value())
    
        const email = data?.email
        
        if(!email){
            throw new HttpsError("invalid-argument", "Email is invalid.")
        }

        const otp = Math.floor(100000 + Math.random() * 900000)
        const expiry = Date.now() + 10 * 60 * 1000

        const otpRef = db.collection("collegesOtp").doc(email)

        await otpRef.set({
            otp:otp,
            expiry: expiry
        })

        const msg = {
            from:"bharatvdeshm2005@gmail.com",
            to: email,
            subject : "Your Verification Code",
            text: `Your verification code is ${otp} (valid for 10 min) `
        }

        try{
            await sgMail.send(msg)
            return {success : true}
        } catch(e){
            await otpRef.delete()
            throw new HttpsError("internal", "Failed to send otp")
    }

})