export const otpTypeDefs = `#graphql
  extend type Mutation {
    requestOtp(purpose: OtpPurpose!): OtpRequestResult! @auth(type: MOBILE_USER)
    verifyOtp(purpose: OtpPurpose!, code: String!): OtpVerifyResult! @auth(type: MOBILE_USER)
  }
`;
