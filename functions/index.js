const functions = require("firebase-functions");
const sgMail = require("@sendgrid/mail");
const admin = require("firebase-admin")
admin.initializeApp();

const apiKey = functions.config().sendgrid.key
sgMail.setApiKey(apiKey)




exports.sendOtp = functions.https.onCall(async(data, context) => {
    try{
        await sgMail.send({
        to:"bharat.deshmukh2024@lpu.in",
        from:"bharatvdeshm2005@gmail.com",
        subject:"Its subject",
        text:"Text opt 12355"
    })
    return {success:"email sent"}
    } catch(e){
        return {success:"false"}
    }
    
})