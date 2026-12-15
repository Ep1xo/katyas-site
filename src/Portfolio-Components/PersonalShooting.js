import React from "react";

const PersonalShooting = () => {

  return (
    <div className="photos-flex-5">
      <div className="all-photos">
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_orange_first_place.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_blue.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_pink.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_white.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_black.JPG`} alt="Приклад портретної фотосесії"/>
      </div>
    </div>
  )  
}

export default PersonalShooting;