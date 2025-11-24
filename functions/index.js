const functions = require("firebase-functions");
const sgMail = require("@sendgrid/mail");
const admin = require("firebase-admin")
admin.initializeApp();

const apiKey = functions.config().sendgrid.key
sgMail.setApiKey(apiKey)




exports.sendOtp = functions.https.onCall(async(data, context) => {
    throw new functions.https.HttpsError("internal", "my intentional error")
})