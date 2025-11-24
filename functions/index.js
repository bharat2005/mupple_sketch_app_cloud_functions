const {onCall,HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params")
const sgMail = require("@sendgrid/mail");
const admin = require("firebase-admin")
admin.initializeApp();


const SENDGRID_API_KEY = defineSecret("SENDGRID_API_KEY")


exports.sendOtp = onCall(
    { secrets: [SENDGRID_API_KEY] },
    async(data, context) => {
    sgMail.setApiKey(SENDGRID_API_KEY.value())
    try{
        await sgMail.send({
            from:"bharatvdeshm2005@gmail.com",
            to:"bharat.deshmukh2024@lpu.in",
            subject:"Otp send subject",
            text:"123455309842"

        })
        return {success : true}
    } catch(e){
        throw new HttpsError("internal", "error to send otp")
    }

})